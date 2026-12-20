# resume-engine

Backend-only (no UI) JavaScript engine that turns **an old, badly formatted resume PDF and/or free-form facts about you** into a
**one-page, ATS-friendly PDF** (plus JSON, plain text and a quality report). Code does everything that can be done reliably with
code; Gemini is used only where language understanding helps, in small cheap steps, so it fits the **free tier**.

```
old PDF ──► layout-aware extraction ──► rule parser ──► (AI only where the parser is unsure)
your context ──► AI extraction (or offline heuristics) ──► merge + conflict report
        ──► normalise (dates, skills taxonomy, order) ──► bullets: lint → AI writer → AI critic (veto) → code fallback
        ──► summary ──► one-page fitter (font/spacing/trim) ──► PDF ──► round-trip ATS verification ──► HR review (advice)
```

## Quick start

```bash
npm install
export GEMINI_API_KEY=...            # free key from https://aistudio.google.com/apikey
node bin/resume-engine.js --estimate # today's remaining free-tier capacity
node bin/resume-engine.js --pdf old.pdf --context notes.txt --jd job.txt --role "Backend Engineer" --out out/
node bin/resume-engine.js --context about-me.txt --out out/      # fresher: no old resume
node bin/resume-engine.js --pdf old.pdf --offline --out out/     # no AI at all
npm test
```

```js
import { ResumeEngine } from './src/index.js';
const engine = ResumeEngine.create({ apiKey: process.env.GEMINI_API_KEY });   // ai:false => pure code
const { pdf, resume, text, report, files } = await engine.enhance({
  pdf: 'old.pdf',                 // path | Buffer (optional)
  context: 'I also built ... ',   // string | file path (optional). With no pdf it builds a resume from scratch
  jobDescription: jdText,         // optional: keyword alignment (only for skills you already evidence)
  targetRole: 'Backend Engineer', // optional
  outDir: 'out/',                 // optional: writes .pdf .json .txt .report.json
});
```

At least one of `pdf` / `context` is required. `report` contains: page fill, font size, what was trimmed, every conflict between the old
resume and your new context, ATS round-trip checks, JD keyword coverage, AI calls per tier, missing information, questions that would
strengthen the resume, and the HR-review output.

## Free-tier budget (10-15 resumes/day)

Quotas configured from your account (requests/day, resets midnight Pacific): `gemini-3.5-flash-lite` 500, `gemini-3.1-flash-lite` 500,
`gemini-3.6-flash` 20, `gemini-3.8-flash` 20, `gemini-4-hydrogen` 20. Override in `ResumeEngine.create({ quotas: { 'gemini-3.6-flash': { rpd: 20, rpm: 5 } } })`.

| step | tier | calls per resume |
|---|---|---|
| OCR (scanned PDFs only) | lite | 0-1 |
| structure sections the parser is unsure about | lite (escalates to standard on failure) | 0-3 |
| extract your free-form context | lite | 0-2 |
| rewrite bullets (batches of <=5 entries) | lite | 1-3 |
| critic with veto (a *different* lite model) | lite | 1-2 |
| summary | lite | 1 |
| classify unknown skills / tighten widow lines | lite | 0-2 |
| HR review (advice only) | standard | 1 |

Typical: **3-14 lite + 1 standard call**. 15 resumes/day is about 15-210 lite and 15 standard calls, against 980 lite / 38 standard / 19 premium available.
Heavy models are never used for bulk work, only for the review and as an escalation path when the lite tier fails.
Safeguards: a persistent per-model ledger (`.resume-engine/quota.json`) that can never exceed the daily limit, a 2% reserve, a per-resume
`RunBudget` (so one resume cannot starve the rest of the day), a content-addressed response cache (re-running costs nothing), RPM pacing
that slows itself after any HTTP 429 and honours `retryDelay`, and automatic fall-through to the deterministic path when the AI is unavailable.

## What is code and what is AI

| code (deterministic, testable) | AI (Gemini, small and validated) |
|---|---|
| PDF text, coordinates, hyperlinks; two-column/sidebar reading order; header/footer removal | OCR of scanned PDFs (Gemini PDF vision) |
| contact, dates, section headings, entries, bullets, education, skills (rule parser + confidence score) | structuring only the sections the parser is unsure of, or a resume with no headings |
| skills taxonomy (canonical names, categories, de-duplication, soft-skill removal) | classifying unknown skills |
| bullet linter + fixer (weak openers, tense, pronouns, filler, length, punctuation) | bullet rewriting + independent critic |
| grounding check: **every number and technology must exist in your sources** | summary wording; HR review |
| merge of old resume + context with conflict reporting | extracting facts from free-form context |
| scoring, one-page fitting, widow removal, trimming order, spacing, PDF drawing | tightening the few lines code could not shorten |
| round-trip ATS verification (re-parse the PDF we wrote) | |

Truthfulness guarantees: AI output is rejected (and the model re-prompted with the exact problem) if it contains a number or technology
that is not in your old resume/context; entries/bullets returned by extraction that are not found in the source text are dropped with a warning;
metrics are never invented (the report asks you for real ones instead); JD keywords are only mirrored when you already evidence them.

## Privacy

Free-tier prompts may be used by Google to improve its products. By default emails, phone numbers, profile links and your name are replaced
by placeholders (`[[EMAIL_1]]`...) before any text leaves the machine and restored afterwards (`pii: false` disables it). Interactions are
requested with `store: false`.

## Gemini API notes (from the docs, Dec 2026)

* Uses the **Interactions API** (`client.interactions.create`, the documented default); `api: 'generateContent'` switches to the legacy API.
* Gemini 3.x/4: `temperature`/`top_p`/`top_k` are never sent; reasoning is controlled with `thinking_level` (lite models `minimal`,
  `gemini-3.8-flash` and `gemini-4-hydrogen` `low`, because `minimal` is not supported there).
* Structured output via `response_format: { type: 'text', mime_type: 'application/json', schema }`; schemas use only the basic JSON-Schema subset.
* If a model rejects an optional parameter (`thinking`, `store`, `max_output_tokens`) the router learns that and retries without it.

## Layout and ATS rules baked in

Single column, standard section titles, selectable text, standard fonts (Helvetica; pass `theme.fontFiles` for a TTF if you need non-Latin
scripts), real hyperlinks, no tables/icons/images, hyphen instead of em dashes, ranges as `Mon YYYY - Mon YYYY`, contact in the body (not
a PDF header). The fitter chooses the largest font (10.5-9.2 pt) that holds all content, removes one-word second lines, trims the lowest-value
content if needed (oldest/lowest-scoring first, never the strongest bullets), then spreads spare height over spacing; sparse resumes get larger
type/margins and the optional "additional information" section so the page is not half empty.

## Layout of the code

`src/ingest` PDF extraction · `src/parse` dates/contact/sections/rule parser · `src/knowledge` skills taxonomy and verbs · `src/llm` models,
quota ledger, router, Gemini client, cache, PII vault · `src/agents` the AI crew and prompts · `src/quality` lint, grounding, compressor, JD match ·
`src/pipeline` merge, normalise, scoring, summary, ATS verification, export · `src/layout` typesetter, fitter, PDF renderer · `src/engine.js` orchestration.

## Honest limitations

* The AI path could not be run against the live Gemini API from the build sandbox (no network access to it). It is tested against a scripted
  fake that enforces the documented request shape (Interactions API fields, no sampling params, PDF as a `document` block), budgets, PII redaction,
  grounding and fallbacks. On your first real run use `--verbose`, check `report.ai.tasks`, and look at the OCR path last (least exercised).
* Nobody can guarantee acceptance by "any" ATS or company; the engine verifies what can be verified (re-parsing its own PDF) and reports the rest.
* One page only. Very dense inputs are trimmed and the report lists exactly what was removed.
* The quota ledger is per machine/process-safe (atomic file writes), not a distributed lock. The free-tier RPM is not published in the docs, so
  the defaults (12/min lite, 5/min heavy) are conservative and self-adjusting.
