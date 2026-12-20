import { S, SECTION_SCHEMA, FULL_SCHEMA, SCHEMAS } from '../schema.js';
import { RouterError } from '../llm/errors.js';
import { checkGrounding } from '../quality/grounding.js';

const RULES = `You are a meticulous resume editor inside an ATS-optimised resume builder.
Never invent facts. Every employer, job title, date, technology, number, percentage, user count and outcome in your output must be present in the supplied source. If something is missing, leave the field empty ("" or []).
Write plain text only (no markdown, no emojis, no em dashes, no special bullet characters).
Answer with JSON only, exactly matching the requested schema.`;

const wrap = (schema) => S.obj({ items: schema });

/**
 * The AI "crew". Every agent is small, single-purpose and runs on the cheap lite tier unless noted, so a whole resume costs
 * roughly 10-15 lite calls and 1 standard-tier call. Each agent returns null (never throws) when the AI is unavailable
 * so the engine can fall back to its deterministic logic.
 */
export function createAgents({ router, vault, log = () => {} }) {
  const redact = (x) => vault.redact(x);
  async function call(run, req) {
    try {
      const out = await router.run({ ...req, budget: run.budget, system: req.system || RULES });
      run.aiLog.push({ task: req.task, model: out.model, tier: out.tier, attempts: out.attempts, cached: !!out.cached });
      return { ...out, data: vault.restore(out.data) };
    } catch (e) {
      if (e instanceof RouterError) { run.aiLog.push({ task: req.task, error: e.message }); log(`AI task ${req.task} failed: ${e.message}`); return null; }
      throw e;
    }
  }

  return {
    /** Transcribe a scanned (image-only) PDF. Uses the model's native PDF vision. */
    async ocr(pdfBuffer, run) {
      return call(run, {
        task: 'ocr', tier: 'lite', escalate: ['standard'], cacheable: true, schema: S.obj({ text: S.str('verbatim transcription') }), depth: 'light', maxOutputTokens: 8000,
        parts: [{ pdf: pdfBuffer }, { text: 'Transcribe this resume verbatim. Keep line breaks, section headings and bullet lines. Do not summarise or correct anything.' }],
        validate: (d) => (!d?.text || d.text.length < 80 ? ['transcription is empty'] : null),
      });
    },

    /** Structure ONE section the rule-based parser was unsure about. */
    async structureSection(type, rawText, hint, run) {
      const schema = SECTION_SCHEMA[type];
      if (!schema) return null;
      const prompt = `TASK: structure_section\nSection type: ${type}\n\nThe text below was extracted from a PDF and may have broken line wraps.\n"""\n${redact(rawText)}\n"""\n\n${hint ? `A rule-based parser produced this draft (may be wrong):\n${JSON.stringify(hint).slice(0, 2500)}\n\n` : ''}Instructions:\n- Split into one array item per ${type === 'skills' ? 'skill category' : type === 'achievements' || type === 'certifications' ? 'item' : 'entry'}.\n- Copy bullet text verbatim, only repairing broken line wraps. Do not rewrite or add anything.\n- Dates as "Mon YYYY" (or "YYYY"); a current role ends with "Present".\n- tech: only technologies explicitly named in that entry's text.`;
      const res = await call(run, { task: `structure_${type}`, tier: 'lite', escalate: ['standard'], schema: wrap(schema), prompt, depth: 'light', validate: (d) => (Array.isArray(d?.items) ? null : ['items must be an array']) });
      return res ? res.data.items : null;
    },

    /** Resume with no recognisable section headings: structure the whole document in one call. */
    async structureFull(rawText, run) {
      const prompt = `TASK: structure_full\nThis is the text of an unformatted, possibly badly structured resume.\n"""\n${redact(rawText)}\n"""\nExtract it into the schema. Rules:\n- Put each job/internship in experience, each project in projects, degrees in education, school marks like "HSC: 88% (2019)" in schoolMarks.\n- Copy bullets verbatim (repair line wraps only). Never add information.\n- Leave basics.email/phone/links empty if they are placeholders like [[EMAIL_1]] (they are restored automatically).`;
      const res = await call(run, { task: 'structure_full', tier: 'lite', escalate: ['standard'], schema: FULL_SCHEMA, prompt, depth: 'light',
        validate: (d) => (d && typeof d === 'object' && (d.experience?.length || d.projects?.length || d.education?.length || d.skills?.length) ? null : ['nothing was extracted']) });
      return res ? res.data : null;
    },

    /** Turn free-form facts the user typed about themselves into structured resume data. */
    async extractContext(contextText, run) {
      const prompt = `TASK: extract_context\nThe candidate wrote the following about themselves (informal, maybe first person, maybe bullet points):\n"""\n${redact(contextText)}\n"""\nExtract everything resume-relevant into the schema.\n- Keep their facts exactly; do not embellish, do not add metrics.\n- Experience: employer, title, dates, and one bullet per distinct responsibility or achievement they mention.\n- Projects: name, technologies, what it does, who uses it, any number they gave.\n- Put target job titles into basics.headline only if explicitly stated.\n- Dates as "Mon YYYY"/"YYYY"; ongoing = "Present".`;
      const res = await call(run, { task: 'extract_context', tier: 'lite', escalate: ['standard'], schema: FULL_SCHEMA, prompt, depth: 'light', validate: (d) => (d && typeof d === 'object' ? null : ['not an object']) });
      return res ? res.data : null;
    },

    /** Rewrite a batch of entries' bullets. Grounding-validated; returns Map(id -> bullets[]). */
    async rewriteBullets(batch, { ledger, maxChars, keywords = [] }, run) {
      const payload = batch.map((e) => ({ id: e.id, kind: e.kind, heading: e.heading, currentRole: e.current, technologies: e.tech, bullets: e.bullets, extraFacts: e.facts || [], maxBullets: Math.max(e.bullets.length, e.facts?.length ? 3 : 0, 1) }));
      const prompt = `TASK: rewrite_bullets\nENTRIES:\n${redact(JSON.stringify(payload, null, 1))}\n\nRewrite the bullets of every entry.\nHard rules:\n1. Keep every fact. Never add employers, tools, numbers, percentages, users or outcomes that are not in that entry's bullets, technologies or extraFacts.\n2. Start each bullet with a strong action verb. Tense: PRESENT imperative form (e.g. "Develop", "Lead") when currentRole is true, otherwise PAST (e.g. "Developed").\n3. One idea per bullet, at most ${maxChars} characters, end with a period. No first person, no "responsible for", "worked on", "helped", "various", "etc".\n4. Name the technologies from the entry once each, where natural.\n5. If a result has no number in the source, describe it qualitatively. Do NOT invent a metric.\n6. Merge exact duplicates. Never output more than maxBullets bullets for an entry. If an entry has no bullets but has extraFacts, write 2-3 bullets using only those facts.\n${keywords.length ? `7. Where it is TRUE, prefer wording that mirrors these job keywords: ${keywords.join(', ')}. Never add a keyword the entry does not already evidence.\n` : ''}Return {"items":[{"id":"...","bullets":["..."]}]} using the same ids.`;
      const schema = wrap(S.arr(S.obj({ id: S.str(), bullets: S.arr(S.str()) })));
      const srcById = Object.fromEntries(batch.map((e) => [e.id, e]));
      const res = await call(run, {
        task: 'rewrite_bullets', tier: 'lite', escalate: [], schema, prompt, depth: 'light', maxOutputTokens: 4000, avoid: run.avoidWriter,
        validate: (d) => {
          if (!Array.isArray(d?.items)) return ['items must be an array'];
          const issues = [];
          for (const it of d.items) {
            if (!srcById[it.id]) { issues.push(`unknown id ${it.id}`); continue; }
            const max = Math.max(srcById[it.id].bullets.length, srcById[it.id].facts?.length ? 3 : 0, 1);
            if (it.bullets.length > max) issues.push(`entry ${it.id}: at most ${max} bullets`);
            for (const b of it.bullets) {
              for (const p of checkGrounding(b, ledger)) issues.push(`entry ${it.id}: "${b.slice(0, 50)}..." ${p}`);
              if (b.length > maxChars * 1.2) issues.push(`entry ${it.id}: bullet longer than ${maxChars} characters`);
            }
          }
          for (const id of Object.keys(srcById)) if (!d.items.some((x) => x.id === id)) issues.push(`missing entry ${id}`);
          return issues;
        },
      });
      return res ? { map: new Map(res.data.items.map((x) => [x.id, x.bullets])), model: res.model } : null;
    },

    /** A second, different lite model audits each rewritten entry against the original (veto power). */
    async critiqueBullets(pairs, run, avoid) {
      const prompt = `TASK: critique_bullets\nFor each entry compare the ORIGINAL bullets with the REWRITE.\n${redact(JSON.stringify(pairs, null, 1))}\n\nSet ok=false when the rewrite (a) adds a fact, number, tool or claim that is not in the original, (b) changes the meaning, (c) is ungrammatical or unclear, or (d) loses an important fact. Otherwise ok=true. problem = one short sentence when ok=false, else "". Use the same ids.`;
      const schema = wrap(S.arr(S.obj({ id: S.str(), ok: S.bool(), problem: S.str() })));
      const res = await call(run, { task: 'critique_bullets', tier: 'lite', escalate: [], schema, prompt, depth: 'light', avoid, validate: (d) => (Array.isArray(d?.items) ? null : ['items must be an array']) });
      return res ? res.data.items : null;
    },

    async writeSummary(facts, { maxChars, ledger, keywords = [] }, run) {
      const prompt = `TASK: write_summary\nFACTS (the only information you may use):\n${redact(JSON.stringify(facts, null, 1))}\n\nWrite the professional summary for the top of this resume.\n- Exactly 2 sentences (3 only if very short), at most ${maxChars} characters in total.\n- No first person (no I, my, we). Begin with the professional identity, e.g. "Systems Engineer at ..." or "Information technology graduate with ...".\n- Mention the 3-5 strongest skills and at most ONE quantified achievement, taken from FACTS.\n- No clichés: hard-working, passionate, team player, seeking, motivated, dynamic, results-driven.\n${keywords.length ? `- If truthful, reflect these target keywords: ${keywords.join(', ')}.\n` : ''}Return {"summary":"..."}.`;
      const res = await call(run, {
        task: 'write_summary', tier: 'lite', escalate: ['standard'], schema: S.obj({ summary: S.str() }), prompt, depth: 'light',
        validate: (d) => {
          const s = d?.summary || '';
          const issues = [];
          if (!s) return ['summary is empty'];
          if (s.length > maxChars * 1.1) issues.push(`summary is ${s.length} characters; maximum ${maxChars}`);
          if (/\b(I|my|we|our)\b/.test(s)) issues.push('remove first-person pronouns');
          if (/hard-?working|passionate|team player|seeking|motivated|dynamic|results-driven/i.test(s)) issues.push('remove clichés');
          issues.push(...checkGrounding(s, ledger));
          return issues;
        },
      });
      return res ? res.data.summary : null;
    },

    async classifySkills(items, categories, run) {
      const prompt = `TASK: classify_skills\nAssign each skill to exactly one category from: ${categories.join(' | ')} | Drop.\nUse Drop for soft skills, vague words or anything that is not a concrete skill, tool or technology.\nSKILLS: ${JSON.stringify(items)}\nReturn {"items":[{"item":"...","category":"..."}]} with the skill names unchanged.`;
      const res = await call(run, { task: 'classify_skills', tier: 'lite', escalate: [], schema: wrap(S.arr(S.obj({ item: S.str(), category: S.str() }))), prompt, depth: 'light', validate: (d) => (Array.isArray(d?.items) ? null : ['items must be an array']) });
      return res ? res.data.items : null;
    },

    /** Shorten bullets that leave a one-word second line (widows) so the page is tighter and cleaner. */
    async tighten(list, { ledger }, run) {
      const prompt = `TASK: tighten_bullets\nShorten each bullet to at most its maxChars by removing words only. Keep the first verb, every technology and every number. Do not add words or facts.\n${redact(JSON.stringify(list, null, 1))}\nReturn {"items":[{"id":"...","text":"..."}]}.`;
      const byId = Object.fromEntries(list.map((x) => [x.id, x]));
      const res = await call(run, {
        task: 'tighten_bullets', tier: 'lite', escalate: [], schema: wrap(S.arr(S.obj({ id: S.str(), text: S.str() }))), prompt, depth: 'light', avoid: run.avoidWriter,
        validate: (d) => (Array.isArray(d?.items) ? d.items.flatMap((x) => [...(byId[x.id] && x.text.length > byId[x.id].maxChars + 2 ? [`${x.id}: still longer than ${byId[x.id].maxChars}`] : []), ...checkGrounding(x.text, ledger)]) : ['items must be an array']),
      });
      return res ? new Map(res.data.items.map((x) => [x.id, x.text])) : null;
    },

    /** One premium-quality HR review per resume (standard tier). Advice only: it never rewrites content. */
    async review(resume, jd, run) {
      const prompt = `TASK: hr_review\nYou are a senior technical recruiter at a top technology company screening this one-page resume${jd ? ' against the job description' : ' for a software engineering role'}.\nRESUME JSON:\n${redact(JSON.stringify(resume)).slice(0, 9000)}\n${jd ? `JOB DESCRIPTION:\n${redact(jd).slice(0, 3000)}\n` : ''}\nGive: score 0-100, 3 strengths, up to 6 concrete issues (section, problem, specific fix that uses only facts already present or asks the candidate for missing facts), and up to 5 questions to ask the candidate whose answers would strengthen the resume (e.g. missing metrics). Be honest and specific.`;
      const schema = S.obj({ score: S.num(), strengths: SCHEMAS.strings, issues: S.arr(S.obj({ section: S.str(), problem: S.str(), fix: S.str() })), questions: SCHEMAS.strings });
      const res = await call(run, { task: 'hr_review', tier: 'standard', escalate: ['premium'], schema, prompt, depth: 'light', cacheable: true, validate: (d) => (typeof d?.score === 'number' ? null : ['score missing']) });
      return res ? res.data : null;
    },
  };
}
