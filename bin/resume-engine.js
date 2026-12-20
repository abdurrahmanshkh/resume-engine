#!/usr/bin/env node
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { ResumeEngine } from '../src/index.js';

const { values: a } = parseArgs({
  options: {
    pdf: { type: 'string' }, context: { type: 'string' }, jd: { type: 'string' }, role: { type: 'string' }, out: { type: 'string', default: 'output' },
    offline: { type: 'boolean', default: false }, estimate: { type: 'boolean', default: false }, 'data-dir': { type: 'string', default: '.resume-engine' },
    'legacy-api': { type: 'boolean', default: false }, 'no-pii-redaction': { type: 'boolean', default: false }, 'no-review': { type: 'boolean', default: false },
    'env-file': { type: 'string' }, verbose: { type: 'boolean', default: false }, help: { type: 'boolean', short: 'h', default: false },
  },
});
if (a.help || (!a.pdf && !a.context && !a.estimate)) {
  console.log(`resume-engine: old resume PDF and/or context -> one-page ATS-friendly PDF

  --pdf <file>        old resume (text-based or scanned PDF)
  --context <text|file>  extra facts about you (text or a .txt/.md file). Alone => build a resume from scratch
  --jd <text|file>    target job description (keywords are mirrored only where you already have the skill)
  --role <title>      target role for the summary
  --out <dir>         output directory (pdf, json, txt, report.json)       [output]
  --offline           no AI at all (pure code path)
  --estimate          print today's remaining free-tier capacity and exit
  --no-pii-redaction  send emails/phones/links to Gemini (default: replaced by placeholders)
  --no-review         skip the final HR-review call
  --legacy-api        use generateContent instead of the Interactions API
  --env-file <file>   load GEMINI_API_KEY from a .env file
  --data-dir <dir>    quota ledger + response cache location                [.resume-engine]
Set GEMINI_API_KEY (free key: https://aistudio.google.com/apikey).`);
  process.exit(0);
}
if (a['env-file']) process.loadEnvFile(a['env-file']);
const engine = ResumeEngine.create({
  ai: !a.offline, dataDir: a['data-dir'], api: a['legacy-api'] ? 'generateContent' : 'interactions',
  options: { pii: !a['no-pii-redaction'], review: !a['no-review'] }, log: a.verbose ? (m) => console.error('[engine]', m) : () => {},
});
if (a.estimate) { console.log(JSON.stringify(engine.estimate(), null, 2)); process.exit(0); }
if (!engine.ai && !a.offline) console.error('GEMINI_API_KEY not set: running offline (code-only) mode.');
const res = await engine.enhance({ pdf: a.pdf, context: a.context, jobDescription: a.jd, targetRole: a.role, outDir: a.out });
const r = res.report;
console.log(`\nResume written: ${res.files.pdf}`);
console.log(`Pages: ${r.pages} | font ${r.fontSize}pt | page fill ${Math.round(r.fillRatio * 100)}% | ATS round-trip score ${r.ats.score}/100`);
console.log(`AI calls: lite ${r.ai.lite}, standard ${r.ai.standard}, premium ${r.ai.premium}${r.ai.fallbacks.length ? ` | fell back to code for: ${r.ai.fallbacks.join(', ')}` : ''}`);
for (const c of r.ats.checks.filter((c) => !c.pass)) console.log(`  ! ${c.id}: ${c.detail}`);
if (r.dropped.length) console.log(`Trimmed to fit one page: ${r.dropped.join('; ')}`);
for (const c of r.conflicts) console.log(`  conflict (${c.entity}.${c.field}): used "${c.kept}" instead of "${c.replaced}"`);
for (const w of r.warnings) console.log(`  warning: ${w}`);
for (const q of [...r.questions, ...(r.review?.questions || [])]) console.log(`  ? ${q}`);
if (r.review) console.log(`HR review score: ${r.review.score}/100`);
