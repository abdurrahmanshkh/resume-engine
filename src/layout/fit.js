import { Typesetter, buildBlocks, layoutBlocks, wrapRich, renderPdf } from './pdfLayout.js';
import { compress } from '../quality/compressor.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const BASE_GAPS = { ratio: 1.2, sectionGap: 5, entryGap: 2, bulletGap: 0.6 };

/**
 * One-page fitter. Strategy (stops at the first step that fits):
 *  1. largest font size (maxFont -> minFont) that holds all content
 *  2. remove one-word second lines ("widows") deterministically, then via the AI tightener hook
 *  3. drop the least valuable content (lowest score first) while protecting the strongest items
 * Afterwards spare height is spread over spacing so the page looks full instead of half-empty.
 */
export async function fitOnePage(input, { theme = {}, sectionOrder, scores = { bullets: {}, entries: {} }, minFont = 9.2, maxFont = 10.5, tighten, log = () => {} } = {}) {
  const ts = new Typesetter(theme);
  const th = ts.theme;
  const avail = ts.pageH - th.marginTop - th.marginBottom;
  const W = ts.pageW - th.marginX * 2;
  const res = clone(input);
  const sc = clone(scores);
  const dropped = [];
  const blocksOf = (r) => buildBlocks(r, { sectionOrder, periodAfterBullets: th.periodAfterBullets });
  const measure = (r, fs, gaps = BASE_GAPS) => layoutBlocks(ts, blocksOf(r), { fs, ...gaps });
  const fitsAt = (r) => { for (let fs = maxFont; fs >= minFont - 1e-9; fs = +(fs - 0.1).toFixed(2)) { const L = measure(r, fs); if (L.height <= avail) return { fs, L }; } return null; };

  const bulletRef = (id) => { const [eid, j] = id.split(':'); for (const k of ['experience', 'projects', 'leadership']) { const e = res[k].find((x) => x.id === eid); if (e && e.bullets[+j] !== undefined) return { e, j: +j }; } return null; };
  const lineCount = (text, indent = 10) => wrapRich(ts, [{ text }], 0 + minFont, [W - indent]).length;

  let fit = fitsAt(res);

  // 2a. deterministic widow removal at the smallest size
  if (!fit) {
    const L = measure(res, minFont);
    for (const w of L.widows) {
      const ref = bulletRef(w.id); if (!ref) continue;
      const text = ref.e.bullets[ref.j];
      const target = lineCount(text) - 1;
      const out = compress(text, (t) => wrapRich(ts, [{ text: t }], minFont, [W - 10]).length <= target);
      if (out.changed && wrapRich(ts, [{ text: out.text }], minFont, [W - 10]).length <= target) { ref.e.bullets[ref.j] = out.text; log(`widow fixed (code): ${w.id}`); }
    }
    fit = fitsAt(res);
  }
  // 2b. AI tightener for the widows that remain
  if (!fit && tighten) {
    const L = measure(res, minFont);
    const items = L.widows.map((w) => { const ref = bulletRef(w.id); if (!ref) return null; const text = ref.e.bullets[ref.j]; const per = lineCount(text) - 1; const maxChars = Math.floor(text.length * 0.86); return { id: w.id, text, maxChars: Math.max(40, maxChars), _per: per }; }).filter(Boolean);
    if (items.length) {
      const map = await tighten(items.map(({ _per, ...x }) => x));
      if (map) for (const [id, text] of map) { const ref = bulletRef(id); if (ref && text && text.length < ref.e.bullets[ref.j].length) ref.e.bullets[ref.j] = text; }
      fit = fitsAt(res);
    }
  }
  // 3. content reduction
  let guard = 0;
  while (!fit && guard++ < 80) {
    const c = dropCandidates(res, sc);
    if (!c.length) break;
    c.sort((a, b) => a.value - b.value);
    const v = c[0];
    v.apply();
    dropped.push(v.what);
    log(`dropped: ${v.what}`);
    fit = fitsAt(res);
  }
  if (!fit) throw new Error('Could not fit the content on one page even after removing optional content.');

  // spread spare height over spacing (bounded) so the page is full and evenly spaced
  let gaps = { ...BASE_GAPS };
  const fs = fit.fs;
  let L = fit.L;
  const grow = (key, step, cap) => { while (gaps[key] + step <= cap + 1e-9) { const t = measure(res, fs, { ...gaps, [key]: +(gaps[key] + step).toFixed(3) }); if (t.height > avail) break; gaps[key] = +(gaps[key] + step).toFixed(3); L = t; } };
  for (let pass = 0; pass < 3; pass++) { grow('sectionGap', 0.5, 11 + pass); grow('entryGap', 0.5, 4 + pass); grow('bulletGap', 0.25, 1.8); grow('ratio', 0.01, 1.28); }
  L = measure(res, fs, gaps);
  return { resume: res, ts, layout: L, fs, gaps, dropped, scores: sc, fillRatio: +(L.height / avail).toFixed(3), availHeight: avail };
}

function dropCandidates(r, sc) {
  const out = [];
  const bs = (e, j) => sc.bullets?.[e.id]?.[j] ?? 5;
  if (r.interests.length) out.push({ value: 0, what: 'interests', apply: () => { r.interests = []; } });
  if (r.languages.length) out.push({ value: 0.5, what: 'languages', apply: () => { r.languages = []; } });
  if (r.schoolMarks.length) out.push({ value: 2.4, what: 'school marks', apply: () => { r.schoolMarks = []; } });
  if (r.certifications.length) out.push({ value: 3, what: `certification: ${r.certifications[r.certifications.length - 1]}`, apply: () => { r.certifications.pop(); } });
  r.achievements.forEach((a, i) => { if (i >= 2 && i === r.achievements.length - 1) out.push({ value: 3.5, what: `achievement: ${a.slice(0, 40)}`, apply: () => { r.achievements.pop(); } }); });
  const trimBullets = (list, minKeep) => list.forEach((e, ei) => {
    const keep = typeof minKeep === 'function' ? minKeep(e, ei) : minKeep;
    for (let j = e.bullets.length - 1; j >= keep; j--) {
      out.push({ value: bs(e, j) + (ei === 0 ? 1.5 : 0), what: `bullet: ${(e.company || e.name || e.org || '')} #${j + 1}`, apply: () => { e.bullets.splice(j, 1); sc.bullets?.[e.id]?.splice(j, 1); } });
    }
  });
  trimBullets(r.experience, (e, i) => (i === 0 ? 2 : 1));
  trimBullets(r.projects, 1);
  trimBullets(r.leadership, 1);
  const es = (e) => sc.entries?.[e.id] ?? 5;
  if (r.projects.length > 2) r.projects.forEach((p, i) => out.push({ value: es(p) + 2.5 - i * 0.01, what: `project: ${p.name}`, apply: () => { r.projects = r.projects.filter((x) => x !== p); } }));
  if (r.experience.length > 3) r.experience.forEach((e, i) => { if (i > 1) out.push({ value: es(e) + 3 - i * 0.01, what: `experience: ${e.company}`, apply: () => { r.experience = r.experience.filter((x) => x !== e); } }); });
  if (r.leadership.length > 1) r.leadership.forEach((l, i) => { if (i > 0) out.push({ value: es(l) + 2 - i * 0.01, what: `leadership: ${l.org || l.role}`, apply: () => { r.leadership = r.leadership.filter((x) => x !== l); } }); });
  // last resorts (still better than failing): second-line trimming of top bullets, then projects/experience beyond the minimum
  trimBullets(r.experience.slice(0, 1), 1);
  if (r.projects.length > 1) r.projects.forEach((p) => out.push({ value: es(p) + 6, what: `project: ${p.name}`, apply: () => { r.projects = r.projects.filter((x) => x !== p); } }));
  return out;
}

export async function renderFitted(fitResult, meta) {
  return renderPdf(fitResult.ts, fitResult.layout, meta);
}

/**
 * Tries progressively roomier variants for SPARSE resumes (short content looks half-empty): adds the optional
 * "additional information" section, then larger type and margins. Picks the first variant that fills >= target of the page.
 * Dense resumes are untouched (variant 0 already fills the page).
 */
export async function fitWithExpansion(resume, opts = {}) {
  const target = opts.fillTarget ?? 0.88;
  const baseOrder = opts.sectionOrder || ['summary', 'skills', 'experience', 'projects', 'education', 'leadership', 'achievements'];
  const theme0 = opts.theme || {};
  const variants = [
    { order: baseOrder, maxFont: opts.maxFont ?? 10.5, theme: theme0 },
    { order: [...baseOrder, 'additional'], maxFont: 10.5, theme: theme0 },
    { order: [...baseOrder, 'additional'], maxFont: 11, theme: { ...theme0, marginX: (theme0.marginX ?? 34) + 4, marginTop: (theme0.marginTop ?? 30) + 6 } },
    { order: [...baseOrder, 'additional'], maxFont: 11.5, theme: { ...theme0, marginX: (theme0.marginX ?? 34) + 8, marginTop: (theme0.marginTop ?? 30) + 12, nameSize: 24 } },
  ];
  let best = null;
  for (const v of variants) {
    const hasExtra = v.order.includes('additional') && !(resume.languages.length || resume.interests.length);
    if (hasExtra && v !== variants[0] && best && variants.indexOf(v) === 1) continue; // nothing extra to add
    const fit = await fitOnePage(resume, { ...opts, sectionOrder: v.order, maxFont: v.maxFont, theme: v.theme });
    fit.sectionOrder = v.order;
    if (!best || fit.fillRatio > best.fillRatio) best = fit;
    if (fit.fillRatio >= target || fit.dropped.length) break;
  }
  return best;
}
