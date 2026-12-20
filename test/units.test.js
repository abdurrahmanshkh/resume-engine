import test from 'node:test';
import assert from 'node:assert/strict';
import { MODELS } from '../src/llm/models.js';
import { QuotaLedger, RunBudget, pacificDay } from '../src/llm/quota.js';
import { ModelRouter } from '../src/llm/router.js';
import { DiskCache } from '../src/llm/cache.js';
import { GeminiClient } from '../src/llm/gemini.js';
import { PiiVault } from '../src/llm/pii.js';
import { normalizeError, parseJsonLoose } from '../src/llm/errors.js';
import { findDates, formatRange, stripDates } from '../src/parse/dates.js';
import { findEmails, findPhones, findUrls } from '../src/parse/contact.js';
import { matchHeading } from '../src/parse/sections.js';
import { fixBullet, lintBullet } from '../src/quality/bulletLint.js';
import { buildLedger, checkGrounding } from '../src/quality/grounding.js';
import { compress } from '../src/quality/compressor.js';
import { extractSkills, lookupSkill } from '../src/knowledge/skills.js';
import { sanitize } from '../src/layout/text.js';

const mkRouter = (client, { now, budget } = {}) => {
  const ledger = new QuotaLedger({ registry: MODELS, file: null, now });
  const router = new ModelRouter({ client, ledger, cache: new DiskCache(null), sleep: async () => {} });
  return { router, ledger };
};
const err = (status, message) => Object.assign(new Error(message), { status });

test('quota ledger: enforces daily limits and resets at the Pacific day boundary', () => {
  let t = new Date('2026-12-20T20:00:00Z');
  const l = new QuotaLedger({ registry: MODELS, file: null, now: () => t });
  for (let i = 0; i < 20; i++) assert.ok(l.reserve('gemini-3.6-flash'));
  assert.equal(l.reserve('gemini-3.6-flash'), false);
  t = new Date('2026-12-21T05:00:00Z'); // 21:00 on Dec 20 in Los Angeles: same quota day
  assert.equal(pacificDay(t), '2026-12-20');
  assert.equal(l.remaining('gemini-3.6-flash'), 0);
  t = new Date('2026-12-21T08:30:00Z'); // 00:30 on Dec 21 in Los Angeles: new quota day
  assert.equal(pacificDay(t), '2026-12-21');
  assert.equal(l.remaining('gemini-3.6-flash'), 20, 'new Pacific day => fresh quota');
});

test('router: 429 with retryDelay moves to the other lite model and slows that model down', async () => {
  const used = [];
  let first = true;
  const client = { generate: async ({ model }) => { used.push(model); if (first) { first = false; throw err(429, JSON.stringify({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'rate limit', details: [{ retryDelay: '12s' }] } })); } return { text: '{"ok":true}' }; } };
  const { router, ledger } = mkRouter(client);
  const r = await router.run({ task: 't', tier: 'lite', prompt: 'x', schema: { type: 'object' } });
  assert.deepEqual(r.data, { ok: true });
  assert.equal(new Set(used).size, 2, 'second attempt must use the other model');
  assert.equal(ledger.used(used[0]), 0, 'rejected request is refunded');
  assert.ok(router.rpmScale[used[0]] < 1);
});

test('router: daily-quota error exhausts the model; heavy tier only when allowed and within budget', async () => {
  const client = { generate: async ({ model }) => { if (/lite/.test(model)) throw err(429, 'Quota exceeded for metric ... PerDay RESOURCE_EXHAUSTED'); return { text: '{"v":1}' }; } };
  let { router, ledger } = mkRouter(client);
  await assert.rejects(() => router.run({ task: 'a', tier: 'lite', prompt: 'x', schema: {}, escalate: [] }), /exhausted/);
  assert.equal(ledger.remaining('gemini-3.5-flash-lite'), 0);
  ({ router, ledger } = mkRouter(client));
  const ok = await router.run({ task: 'b', tier: 'lite', prompt: 'y', schema: {}, escalate: ['standard'], budget: new RunBudget({ lite: 10, standard: 1 }) });
  assert.equal(ok.tier, 'standard');
  ({ router } = mkRouter(client));
  await assert.rejects(() => router.run({ task: 'c', tier: 'lite', prompt: 'z', schema: {}, escalate: ['standard'], budget: new RunBudget({ lite: 10, standard: 0 }) }), /exhausted|budget/);
});

test('router: invalid JSON triggers a corrective retry that includes the problem', async () => {
  const seen = [];
  const client = { generate: async ({ parts }) => { seen.push(parts.map((p) => p.text).join('')); return { text: seen.length === 1 ? 'Sure! here you go' : '{"a":1}' }; } };
  const { router } = mkRouter(client);
  const r = await router.run({ task: 'j', tier: 'lite', prompt: 'p', schema: { type: 'object' } });
  assert.deepEqual(r.data, { a: 1 });
  assert.match(seen[1], /previous answer had these problems/);
});

test('router: learns to drop a parameter a model rejects, without wasting quota', async () => {
  const calls = [];
  const client = { generate: async ({ model, thinking, omit }) => { calls.push({ thinking, omit: [...omit] }); if (thinking && !omit.has('thinking')) throw err(400, 'INVALID_ARGUMENT: thinking_level minimal is not supported'); return { text: '{"x":1}' }; } };
  const { router, ledger } = mkRouter(client);
  const r = await router.run({ task: 'p', tier: 'lite', prompt: 'p', schema: {} });
  assert.deepEqual(r.data, { x: 1 });
  assert.ok(calls.length >= 2 && calls.length <= 3);
  assert.ok(!calls.at(-1).thinking || calls.at(-1).omit.includes('thinking'));
  assert.equal(ledger.used(r.model), 1, 'rejected calls were refunded; only the successful call counts');
});

test('router: cache makes repeated requests free; load is balanced over the lite models', async () => {
  let n = 0;
  const models = new Map();
  const client = { generate: async ({ model }) => { n++; models.set(model, (models.get(model) || 0) + 1); return { text: '{"n":' + n + '}' }; } };
  const { router } = mkRouter(client);
  await router.run({ task: 'c', tier: 'lite', prompt: 'same', schema: {} });
  await router.run({ task: 'c', tier: 'lite', prompt: 'same', schema: {} });
  assert.equal(n, 1);
  await Promise.all(Array.from({ length: 10 }, (_, i) => router.run({ task: 'b', tier: 'lite', prompt: `q${i}`, schema: {} })));
  assert.equal(models.size, 2);
  for (const v of models.values()) assert.ok(v >= 3, JSON.stringify([...models]));
});

test('gemini client: Interactions API request shape (no sampling params, store=false, PDF as document)', async () => {
  let req;
  const sdk = { interactions: { create: async (r) => { req = r; return { output_text: '{"a":1}', usage: { total_tokens: 5 } }; } } };
  const c = new GeminiClient({ sdk });
  const out = await c.generate({ model: 'gemini-3.5-flash-lite', system: 'sys', parts: [{ pdf: Buffer.from('%PDF-1.4') }, { text: 'go' }], schema: { type: 'object' }, thinking: 'minimal', maxOutputTokens: 500 });
  assert.equal(out.text, '{"a":1}');
  assert.equal(req.model, 'gemini-3.5-flash-lite');
  assert.equal(req.system_instruction, 'sys');
  assert.deepEqual(req.generation_config, { thinking_level: 'minimal', max_output_tokens: 500 });
  assert.deepEqual(req.response_format, { type: 'text', mime_type: 'application/json', schema: { type: 'object' } });
  assert.equal(req.store, false);
  assert.equal(req.input[0].type, 'document'); assert.equal(req.input[0].mime_type, 'application/pdf');
  assert.ok(!('temperature' in req) && !('temperature' in req.generation_config));
});

test('pii vault: identifiers never leave, and are restored afterwards', () => {
  const v = new PiiVault(); v.addKnown('NAME', 'Riya Mehta');
  const red = v.redact('Riya Mehta, riya@example.com, +91 98765 43210, linkedin.com/in/riya: Built APIs');
  assert.ok(!/riya|98765/i.test(red.replace(/\[\[[A-Z_0-9]+\]\]/g, '')));
  assert.equal(v.restore(red), 'Riya Mehta, riya@example.com, +91 98765 43210, linkedin.com/in/riya: Built APIs');
});

test('errors: retryDelay and quota kinds are understood', () => {
  assert.equal(normalizeError(err(429, '{"error":{"code":429,"message":"x","details":[{"retryDelay":"17s"}]}}')).retryAfterMs, 17000);
  assert.equal(normalizeError(err(429, 'GenerateRequestsPerDayPerProjectPerModel exceeded')).kind, 'quota');
  assert.equal(normalizeError(err(503, 'The model is overloaded')).kind, 'server');
  assert.deepEqual(parseJsonLoose('```json\n{"a":[1]}\n```'), { a: [1] });
});

test('dates, contact and headings', () => {
  assert.equal(formatRange(findDates('Jun 2022 - Dec 2022')[0].start, findDates('Jun 2022 - Dec 2022')[0].end), 'Jun 2022 - Dec 2022');
  assert.equal(findDates('06/2022 \u2013 Present')[0].end.present, true);
  assert.equal(stripDates('Zoho Corp Jan 2020 - Mar 2021'), 'Zoho Corp');
  assert.deepEqual(findEmails('mail me: a.b@c.io!'), ['a.b@c.io']);
  assert.equal(findPhones('Call +91 98765 43210 or 2019 - 2023')[0], '+91 98765 43210');
  assert.deepEqual(findUrls('Built with Node.js and Next.js; see github.com/x/y').filter((u) => /github/.test(u)), ['github.com/x/y']);
  assert.ok(!findUrls('Node.js Next.js Vue.js').length);
  assert.equal(matchHeading('WORK HISTORY')?.key, 'experience');
  assert.equal(matchHeading('Achievements and Certifications')?.key, 'achievements');
  assert.equal(matchHeading('Skills: Java, Python'), null);
});

test('bullet fixer and linter', () => {
  assert.equal(fixBullet('Responsible for developing backend services in Java', { current: true }), 'Develop backend services in Java.');
  assert.equal(fixBullet('I utilized React in order to build dashboards', { current: false }), 'Used React to build dashboards.');
  assert.ok(lintBullet('Helped with stuff etc').issues.length >= 3);
  assert.ok(lintBullet('Reduced API latency by 40% by caching hot queries in Redis.').score >= 95);
});

test('grounding: invented numbers and technologies are caught, formatting variants are not', () => {
  const led = buildLedger(['served 100,000 users with Java, cut time by 40%']);
  assert.deepEqual(checkGrounding('Served 100K+ users using Java', led), []);
  assert.equal(checkGrounding('Cut cost by 60% with Kubernetes', led).length, 2);
});

test('skills taxonomy and compressor', () => {
  assert.equal(lookupSkill('reactjs').name, 'React.js');
  assert.deepEqual(extractSkills('Used Node.js, express and postgres with Go and C++').map((s) => s.name), ['Node.js', 'Express.js', 'PostgreSQL', 'Go', 'C++']);
  const c = compress('Successfully built a wide variety of reports in order to help teams', (s) => s.length < 50);
  assert.ok(c.text.length < 'Successfully built a wide variety of reports in order to help teams'.length);
});

test('sanitiser keeps PDFs ATS-safe (no em dashes, no unsupported glyphs)', () => {
  assert.equal(sanitize('A \u2014 B \u2013 C \u201Cq\u201D \u{1F680} caf\u00E9'), 'A - B - C "q" caf\u00E9');
});
