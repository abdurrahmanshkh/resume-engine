import fs from 'node:fs';
import path from 'node:path';
import { extractPdf } from './ingest/pdfText.js';
import { ruleParse } from './parse/ruleParser.js';
import { coerceResume, emptyResume, isCurrent, SECTION_SCHEMA } from './schema.js';
import { MODELS } from './llm/models.js';
import { QuotaLedger, RunBudget } from './llm/quota.js';
import { ModelRouter } from './llm/router.js';
import { GeminiClient } from './llm/gemini.js';
import { DiskCache } from './llm/cache.js';
import { PiiVault } from './llm/pii.js';
import { createAgents } from './agents/agents.js';
import { fixBullet, lintBullet } from './quality/bulletLint.js';
import { buildLedger } from './quality/grounding.js';
import { extractJdKeywords, resumeText, coverage } from './quality/jdMatch.js';
import { compress } from './quality/compressor.js';
import { mergeResumes, sim } from './pipeline/merge.js';
import { normalizeResume } from './pipeline/normalize.js';
import { buildScores } from './pipeline/scoring.js';
import { summaryFacts, templateSummary, summaryQuality, workMonths, isInternTitle } from './pipeline/summary.js';
import { heuristicContext, asExtracted } from './pipeline/context.js';
import { verifyPdf } from './pipeline/ats.js';
import { resumeToText } from './pipeline/export.js';
import { fitWithExpansion, renderFitted } from './layout/fit.js';
import { parseDate, monthIndex } from './parse/dates.js';
import { CATEGORIES } from './knowledge/skills.js';

export const DEFAULT_OPTIONS = {
  resumesPerDay: 15, maxBulletChars: 135, summaryMaxChars: 330, pii: true, review: true, summary: true, bulletPeriod: true,
  minFont: 9.2, maxFont: 10.5, fillTarget: 0.88, theme: {}, sectionOrder: null, reserveFraction: 0.02,
};
const readMaybeFile = (x) => { if (x == null) return ''; if (Buffer.isBuffer(x)) return x.toString('utf8'); const s = String(x); if (s.length < 400 && !s.includes('\n') && fs.existsSync(s) && fs.statSync(s).isFile()) return fs.readFileSync(s, 'utf8'); return s; };
const slug = (s) => String(s || 'resume').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'resume';
const containment = (text, srcSet) => { const t = (String(text).toLowerCase().match(/[a-z0-9+#.]{3,}/g) || []); return t.length ? t.filter((w) => srcSet.has(w)).length / t.length : 1; };
const wordSet = (s) => new Set(String(s).toLowerCase().match(/[a-z0-9+#.]{3,}/g) || []);

export class ResumeEngine {
  constructor({ router, ledger, ai = true, options = {}, log = () => {}, dataDir } = {}) {
    Object.assign(this, { router, ledger, ai, log, dataDir });
    this.options = { ...DEFAULT_OPTIONS, ...options };
  }

  /** Convenience factory: wires the Gemini client, quota ledger (persisted), cache and router. */
  static create({ apiKey, client, ai = true, dataDir = '.resume-engine', registry, quotas = {}, options = {}, log = () => {}, api = 'interactions', sleep } = {}) {
    const reg = JSON.parse(JSON.stringify(registry || MODELS));
    for (const [m, q] of Object.entries(quotas)) if (reg[m]) Object.assign(reg[m], q);
    const o = { ...DEFAULT_OPTIONS, ...options };
    const ledger = new QuotaLedger({ registry: reg, file: dataDir ? path.join(dataDir, 'quota.json') : null, reserveFraction: o.reserveFraction });
    let useAi = ai;
    let cl = client;
    if (useAi && !cl) {
      try { cl = new GeminiClient({ apiKey, api }); } catch (e) { log(`AI disabled: ${e.message}`); useAi = false; }
    }
    const router = new ModelRouter({ client: cl, ledger, registry: reg, cache: new DiskCache(dataDir ? path.join(dataDir, 'cache') : null), log, ...(sleep ? { sleep } : {}) });
    return new ResumeEngine({ router, ledger, ai: useAi, options, log, dataDir });
  }

  /** What one resume costs and how many fit in today's remaining free quota. */
  estimate() {
    const perResume = { lite: 14, standard: 1 };
    const rem = { lite: this.ledger.tierRemaining('lite'), standard: this.ledger.tierRemaining('standard'), premium: this.ledger.tierRemaining('premium') };
    const heavy = rem.standard + rem.premium;
    return { typicalCallsPerResume: { ...perResume, premium: 0 }, remainingToday: rem, resumesPossibleToday: Math.max(0, Math.min(Math.floor(rem.lite / perResume.lite), Math.floor(heavy / perResume.standard))), quota: this.ledger.summary() };
  }

  async enhance({ pdf, context, jobDescription, targetRole = '', outDir, fileName, resumesLeftToday } = {}) {
    const o = this.options;
    if (!pdf && !context) throw new Error('Provide an old resume PDF, extra context about yourself, or both.');
    const contextText = readMaybeFile(context).trim();
    const jd = readMaybeFile(jobDescription).trim();
    const vault = new PiiVault({ enabled: o.pii });
    const run = { budget: RunBudget.plan(this.ledger, resumesLeftToday ?? o.resumesPerDay), aiLog: [], avoidWriter: [] };
    const agents = createAgents({ router: this.router, vault, log: this.log });
    const ai = this.ai;
    const warnings = [], fallbacks = [];
    const mode = pdf && contextText ? 'pdf+context' : pdf ? 'pdf' : 'context-only';

    // 1. ingest -----------------------------------------------------------------------------------------------
    let extracted = null, sourceText = '';
    const pdfBuf = pdf ? (typeof pdf === 'string' ? fs.readFileSync(pdf) : Buffer.from(pdf)) : null;
    if (pdfBuf) {
      extracted = await extractPdf(pdfBuf);
      if (extracted.scanned) {
        if (!ai) throw new Error('This PDF has no text layer (scanned image). Enable AI (Gemini) for OCR or supply a text-based PDF.');
        const ocr = await agents.ocr(pdfBuf, run);
        if (!ocr) throw new Error('The PDF is a scan and OCR failed.');
        extracted = asExtracted(ocr.data.text);
        warnings.push('Scanned PDF: text was transcribed with Gemini vision; please proof-read the result.');
      }
      sourceText = extracted.text;
    }

    // 2. deterministic parse + 3. AI structuring where the parser is unsure -----------------------------------
    let resume = emptyResume();
    let parseInfo = null;
    if (extracted) {
      parseInfo = ruleParse(extracted);
      resume = parseInfo.resume;
      vault.addKnown('NAME', resume.basics.name);
      if (ai && (parseInfo.unstructured || parseInfo.confidence < 0.65)) resume = await this._aiStructure(parseInfo, extracted, agents, run, fallbacks, warnings);
    }

    // 4. user context ------------------------------------------------------------------------------------------
    if (contextText) {
      let ctxRes = null;
      if (ai) { const data = await agents.extractContext(contextText, run); if (data) ctxRes = this._grounded(coerceResume(data), contextText, warnings, 'context'); else fallbacks.push('extract_context'); }
      if (!ctxRes) { const h = heuristicContext(contextText); ctxRes = h.resume; if (h.unused.length) warnings.push(`${h.unused.length} sentence(s) of free-form context could not be used without AI (offline mode).`); }
      const m = mergeResumes(resume, ctxRes);
      resume = m.resume;
      if (!resume.basics.name) { const nm = ctxRes.basics.name; if (nm) resume.basics.name = nm; }
      vault.addKnown('NAME', resume.basics.name);
    }
    const sourceAll = [sourceText, contextText].filter(Boolean).join('\n');
    if (!resume.basics.name) warnings.push('No name could be detected. Add it to the context (e.g. "My name is ...").');

    // 5. normalise ---------------------------------------------------------------------------------------------
    resume = await normalizeResume(resume, { classify: ai ? async (items) => agents.classifySkills(items, CATEGORIES, run) : null });
    const jdKeywords = extractJdKeywords(jd);
    const text0 = resumeText(resume).toLowerCase();
    const evidenced = jdKeywords.filter((k) => text0.includes(k.term.toLowerCase())).map((k) => k.term);

    // 6. bullets: lint -> AI rewrite (writer) -> AI veto (critic) -> deterministic fallback -------------------
    const ledger = buildLedger([sourceAll]);
    const bulletStats = await this._enhanceBullets(resume, { agents, run, ledger, keywords: evidenced.slice(0, 12), fallbacks });

    // 7. summary ---------------------------------------------------------------------------------------------
    resume.summary = await this._summary(resume, { agents, run, ledger, keywords: jdKeywords, targetRole, fallbacks });

    // 8. one-page layout --------------------------------------------------------------------------------------
    const order = o.sectionOrder || this._sectionOrder(resume);
    const scores = buildScores(resume, jdKeywords);
    const fit = await fitWithExpansion(resume, {
      theme: { page: 'A4', ...o.theme }, sectionOrder: order, scores, minFont: o.minFont, maxFont: o.maxFont, fillTarget: o.fillTarget, log: this.log,
      tighten: ai ? async (items) => agents.tighten(items, { ledger }, run) : null,
    });
    const final = fit.resume;
    final.skills = final.skills.map((g) => ({ ...g, items: g.items.slice(0, 16) }));
    const pdfOut = await renderFitted(fit, { title: `${final.basics.name} - Resume`, author: final.basics.name, subject: final.basics.headline || (final.experience[0]?.title ?? ''), keywords: final.skills.flatMap((g) => g.items).slice(0, 12).join(', ') });

    // 9. verification + review ---------------------------------------------------------------------------------
    const ats = await verifyPdf(pdfOut, final, { keywords: jdKeywords, expectedLinks: final.basics.links.length + (final.basics.email ? 1 : 0) });
    let review = null;
    if (ai && o.review) { review = await agents.review(final, jd, run); if (!review) fallbacks.push('hr_review'); }
    const text = resumeToText(final);
    const report = this._report({ mode, fit, ats, review, run, fallbacks, warnings, resume: final, bulletStats, parseInfo, jdKeywords, jd, resumeBefore: resume, extracted });

    const result = { pdf: pdfOut, resume: final, text, report };
    if (outDir) {
      fs.mkdirSync(outDir, { recursive: true });
      const base = path.join(outDir, fileName || `${slug(final.basics.name)}-resume`);
      fs.writeFileSync(`${base}.pdf`, pdfOut); fs.writeFileSync(`${base}.json`, JSON.stringify(final, null, 2));
      fs.writeFileSync(`${base}.txt`, text); fs.writeFileSync(`${base}.report.json`, JSON.stringify(report, null, 2));
      result.files = { pdf: `${base}.pdf`, json: `${base}.json`, text: `${base}.txt`, report: `${base}.report.json` };
    }
    return result;
  }

  /* ------------------------------ internals ------------------------------ */
  _grounded(r, sourceText, warnings, label) {
    const src = wordSet(sourceText);
    const keepBullets = (list, what) => list.filter((b) => { const ok = containment(b, src) >= 0.6; if (!ok) warnings.push(`Dropped an unverifiable ${what} bullet from ${label}: "${b.slice(0, 60)}..."`); return ok; });
    for (const e of r.experience) e.bullets = keepBullets(e.bullets, 'experience');
    for (const p of r.projects) p.bullets = keepBullets(p.bullets, 'project');
    for (const l of r.leadership) l.bullets = keepBullets(l.bullets, 'leadership');
    r.experience = r.experience.filter((e) => containment(`${e.company} ${e.title}`, src) >= 0.5);
    r.projects = r.projects.filter((p) => containment(p.name, src) >= 0.5);
    r.achievements = r.achievements.filter((a) => containment(a, src) >= 0.6);
    r.certifications = r.certifications.filter((a) => containment(a, src) >= 0.6);
    for (const k of ['email', 'phone']) if (r.basics[k] && !sourceText.replace(/\s/g, '').toLowerCase().includes(r.basics[k].replace(/\s/g, '').toLowerCase())) r.basics[k] = '';
    return r;
  }

  async _aiStructure(parsed, extracted, agents, run, fallbacks, warnings) {
    const base = parsed.resume;
    const srcText = extracted.text;
    if (parsed.unstructured) {
      const data = await agents.structureFull(srcText, run);
      if (!data) { fallbacks.push('structure_full'); return base; }
      const ai = this._grounded(coerceResume(data), srcText, warnings, 'the old resume');
      for (const k of ['name', 'email', 'phone', 'location', 'headline']) ai.basics[k] = base.basics[k] || ai.basics[k];
      ai.basics.links = base.basics.links.length ? base.basics.links : ai.basics.links;
      ai.meta.notes.push('The old resume had no recognisable section headings; Gemini structured it.');
      return ai;
    }
    const r = base;
    for (const s of parsed.sections) {
      const conf = parsed.conf.sections[s.key];
      if (conf == null || conf >= 0.7 || !SECTION_SCHEMA[s.key]) continue;
      const items = await agents.structureSection(s.key, s.lines.join('\n'), null, run);
      if (!items) { fallbacks.push(`structure_${s.key}`); continue; }
      const c = this._grounded(coerceResume({ [s.key]: items }), srcText, warnings, 'the old resume');
      if (s.key === 'achievements' || s.key === 'certifications') r[s.key] = items.map(String);
      else r[s.key] = c[s.key];
    }
    return r;
  }

  async _enhanceBullets(r, { agents, run, ledger, keywords, fallbacks }) {
    const o = this.options;
    const stats = { entries: 0, aiImproved: 0, fallback: 0 };
    const groups = [['experience', r.experience, (e) => ({ heading: `${e.title} at ${e.company}`, current: isCurrent(e.end) })], ['project', r.projects, (e) => ({ heading: e.name, current: false })], ['leadership', r.leadership.filter((l) => l.org || l.role), (e) => ({ heading: `${e.role} ${e.org}`, current: false })]];
    const pre = new Map(), meta = new Map();
    for (const [kind, list, info] of groups) for (const e of list) {
      const { heading, current } = info(e);
      const fixed = e.bullets.map((b) => fixBullet(b, { current, period: o.bulletPeriod }));
      pre.set(e.id, fixed); meta.set(e.id, { kind, heading, current, tech: e.tech || [], e });
      stats.entries++;
    }
    const finalize = (id, bullets) => { const m = meta.get(id); m.e.bullets = bullets.map((b) => { let t = fixBullet(b, { current: m.current, period: o.bulletPeriod }); if (t.length > o.maxBulletChars * 1.15) t = compress(t, (x) => x.length <= o.maxBulletChars).text; return t; }); };
    for (const id of pre.keys()) finalize(id, pre.get(id)); // deterministic baseline (also the fallback)
    if (!this.ai) { stats.fallback = stats.entries; return stats; }

    const items = [...meta.entries()].filter(([id, m]) => pre.get(id).length || m.e.facts?.length).map(([id, m]) => ({ id, kind: m.kind, heading: m.heading, current: m.current, tech: m.tech, bullets: pre.get(id), facts: m.e.facts || [] }));
    const needs = items.filter((it) => keywords.length || it.bullets.some((b) => lintBullet(b, { current: it.current, maxChars: o.maxBulletChars }).score < 90) || !it.bullets.length);
    const chunks = [];
    let cur = [], n = 0;
    for (const it of needs) { if (cur.length >= 5 || n + it.bullets.length > 12) { chunks.push(cur); cur = []; n = 0; } cur.push(it); n += it.bullets.length; }
    if (cur.length) chunks.push(cur);
    const rewritten = new Map();
    let writerModel = null;
    const results = await Promise.all(chunks.map((ch) => agents.rewriteBullets(ch, { ledger, maxChars: o.maxBulletChars, keywords }, run)));
    results.forEach((res, i) => { if (!res) { fallbacks.push('rewrite_bullets'); return; } writerModel = writerModel || res.model; for (const [id, b] of res.map) if (chunks[i].some((c) => c.id === id)) rewritten.set(id, b); });
    if (!rewritten.size) return { ...stats, fallback: stats.entries };

    // critic with veto
    const pairs = [...rewritten.entries()].map(([id, bullets]) => ({ id, original: pre.get(id), rewrite: bullets }));
    const verdicts = new Map();
    const pchunks = []; for (let i = 0; i < pairs.length; i += 6) pchunks.push(pairs.slice(i, i + 6));
    const cr = await Promise.all(pchunks.map((c) => agents.critiqueBullets(c, run, writerModel ? [writerModel] : [])));
    cr.forEach((v) => { if (v) for (const x of v) verdicts.set(x.id, x); else fallbacks.push('critique_bullets'); });
    for (const [id, bullets] of rewritten) {
      const v = verdicts.get(id);
      if (v && v.ok === false) { stats.fallback++; this.log(`critic rejected rewrite of ${id}: ${v.problem}`); continue; }
      if (!bullets.length && pre.get(id).length) { stats.fallback++; continue; }
      finalize(id, bullets); stats.aiImproved++;
    }
    return stats;
  }

  async _summary(r, { agents, run, ledger, keywords, targetRole, fallbacks }) {
    const o = this.options;
    if (!o.summary) return '';
    const facts = summaryFacts(r, { targetRole, keywords });
    const existing = r.summary && summaryQuality(r.summary).ok ? r.summary : '';
    if (this.ai) {
      const s = await agents.writeSummary(facts, { maxChars: o.summaryMaxChars, ledger, keywords: keywords.filter((k) => k.kind === 'skill').slice(0, 8).map((k) => k.term) }, run);
      if (s) return s.replace(/\s+/g, ' ').trim();
      fallbacks.push('write_summary');
    }
    return existing || templateSummary(r, facts);
  }

  _sectionOrder(r) {
    const months = workMonths(r);
    const edu = r.education[0];
    const endIdx = edu ? monthIndex(parseDate(edu.end)) : null;
    const now = new Date().getFullYear() * 12 + new Date().getMonth();
    const recentGrad = endIdx != null && endIdx >= now - 12;
    if (!r.experience.length || (months < 9 && recentGrad)) return ['summary', 'education', 'skills', 'projects', 'experience', 'leadership', 'achievements'];
    return ['summary', 'skills', 'experience', 'projects', 'education', 'leadership', 'achievements'];
  }

  _report({ mode, fit, ats, review, run, fallbacks, warnings, resume, bulletStats, parseInfo, jdKeywords, jd, extracted }) {
    const calls = run.aiLog.filter((c) => !c.error);
    const byTier = (t) => calls.filter((c) => c.tier === t).length;
    const missing = [], questions = [];
    if (!resume.basics.email) missing.push('email'); if (!resume.basics.phone) missing.push('phone'); if (!resume.basics.location) missing.push('location');
    if (!resume.basics.links.some((l) => l.label === 'linkedin')) missing.push('LinkedIn URL');
    const bullets = [...resume.experience, ...resume.projects].flatMap((e) => e.bullets);
    const metric = bullets.filter((b) => lintBullet(b).hasMetric).length;
    if (bullets.length && metric / bullets.length < 0.3) questions.push('Fewer than 30% of your bullets contain a measurable result. For your 3 strongest bullets, add a real number: users, % improvement, time saved, records handled, team size.');
    if (!resume.projects.length && !resume.experience.length) questions.push('No experience or projects found. Add 2-3 projects with what you built, technologies used and who used it.');
    if (fit.fillRatio < 0.8) questions.push(`The page is only ${Math.round(fit.fillRatio * 100)}% full. Add another project, leadership role or achievement to strengthen it.`);
    return {
      mode, pages: ats.pages, fontSize: fit.fs, spacing: fit.gaps, fillRatio: fit.fillRatio, sectionOrder: fit.sectionOrder, dropped: fit.dropped,
      parse: parseInfo ? { confidence: +parseInfo.confidence.toFixed(2), unstructured: parseInfo.unstructured, scanned: !!extracted?.scanned, columns: extracted?.columns } : null,
      ai: { enabled: this.ai, lite: byTier('lite'), standard: byTier('standard'), premium: byTier('premium'), cachedCalls: calls.filter((c) => c.cached).length, tasks: run.aiLog, fallbacks: [...new Set(fallbacks)], budget: run.budget.max, bullets: bulletStats },
      quota: this.ledger.summary(),
      conflicts: resume.meta.conflicts, notes: resume.meta.notes, warnings,
      ats, jd: jdKeywords.length ? { keywords: jdKeywords.slice(0, 20).map((k) => k.term), coverage: coverage(resume, jdKeywords) } : null,
      review, missing, questions,
    };
  }
}
