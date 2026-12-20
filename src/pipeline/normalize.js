import { lookupSkill, extractSkills, CATEGORIES } from '../knowledge/skills.js';
import { parseDate, formatDate, monthIndex } from '../parse/dates.js';
import { sim } from './merge.js';
import { isCurrent } from '../schema.js';

const SOFT = /^(communication|teamwork|team work|leadership|problem[- ]solving|time management|adaptability|creativity|critical thinking|collaboration|interpersonal|hard[- ]working|quick learner|work ethic|ms office|microsoft office)(\s+skills)?$/i;
const LABEL_MAP = [[/lang/i, 'Languages'], [/database|db|data store/i, 'Backend and Databases'], [/backend|server|framework|librar/i, 'Backend and Databases'], [/front|web|ui/i, 'Frontend'], [/cloud|devops|deploy|infra/i, 'Cloud and DevOps'], [/ai|ml|machine|data|analytic/i, 'AI and Data'], [/tool|platform|software|ide/i, 'Tools'], [/concept|core|fundamental|cs\b/i, 'Core Concepts']];

export const normDate = (s) => { if (!s) return ''; if (isCurrent(s)) return 'Present'; const d = parseDate(s); return d ? formatDate(d) : String(s).trim(); };
const endIdx = (e) => (isCurrent(e.end) ? 1e9 : monthIndex(parseDate(e.end) || parseDate(e.start)) ?? -1);
const startIdx = (e) => monthIndex(parseDate(e.start)) ?? -1;

export async function regroupSkills(groups, { classify, extraItems = [] } = {}) {
  const flat = [];
  for (const g of groups) for (const it of g.items) flat.push({ item: it, label: g.category });
  for (const it of extraItems) flat.push({ item: it, label: '' });
  const placed = new Map(CATEGORIES.map((c) => [c, []]));
  const unknown = [];
  const seen = new Set();
  const dropped = [];
  for (const { item, label } of flat) {
    const clean = item.replace(/^[-*\u2022]\s*/, '').trim();
    if (!clean || clean.length > 40) continue;
    if (SOFT.test(clean)) { dropped.push(clean); continue; }
    const k = lookupSkill(clean);
    const name = k ? k.name : clean;
    if (seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    if (k) { placed.get(k.category).push(name); continue; }
    const mapped = LABEL_MAP.find(([re]) => re.test(label || ''));
    if (mapped) placed.get(mapped[1]).push(name); else unknown.push(name);
  }
  if (unknown.length) {
    const cls = classify ? await classify(unknown) : null;
    const m = new Map((cls || []).map((x) => [x.item, x.category]));
    for (const u of unknown) { const c = m.get(u); if (c === 'Drop') { dropped.push(u); continue; } placed.get(CATEGORIES.includes(c) ? c : 'Tools').push(u); }
  }
  return { groups: CATEGORIES.map((c) => ({ category: c, items: placed.get(c) })).filter((g) => g.items.length), dropped };
}

/** Deterministic clean-up of the structured resume (dates, ordering, ids, duplicates, skills). */
export async function normalizeResume(r, { classify, ai = false } = {}) {
  const notes = [];
  r.basics.email = r.basics.email.toLowerCase();
  const seenL = new Set();
  r.basics.links = r.basics.links.filter((l) => { const k = l.url.toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''); if (seenL.has(k)) return false; seenL.add(k); return true; });
  const rank = { linkedin: 0, github: 1, gitlab: 1, portfolio: 2, profile: 3, other: 4 };
  r.basics.links.sort((a, b) => (rank[a.label] ?? 4) - (rank[b.label] ?? 4));

  for (const e of r.experience) { e.start = normDate(e.start); e.end = normDate(e.end); if (!e.end && e.start && /present|current/i.test(e.title)) e.end = 'Present'; e.bullets = e.bullets.filter(Boolean); }
  r.experience.sort((a, b) => endIdx(b) - endIdx(a) || startIdx(b) - startIdx(a));
  for (const e of r.education) { e.start = normDate(e.start); e.end = normDate(e.end); if (e.start && e.end && e.start === e.end) e.start = ''; }
  r.education.sort((a, b) => endIdx(b) - endIdx(a));
  for (const l of r.leadership) { l.start = normDate(l.start); l.end = normDate(l.end); }
  for (const p of r.projects) { p.date = p.date ? (parseDate(p.date) ? formatDate(parseDate(p.date)) : p.date) : ''; }

  // technologies that appear in bullets but not in the skills section (truthful: they are in the user's own text)
  const have = new Set(r.skills.flatMap((g) => g.items.map((i) => (lookupSkill(i)?.name || i).toLowerCase())));
  const extra = [];
  for (const e of [...r.experience, ...r.projects]) for (const s of extractSkills([...e.bullets, ...(e.tech || [])].join(' '))) if (!have.has(s.name.toLowerCase()) && !extra.includes(s.name)) extra.push(s.name);
  const { groups, dropped } = await regroupSkills(r.skills, { classify, extraItems: extra.slice(0, 8) });
  r.skills = groups;
  if (extra.length) notes.push(`Added technologies found in your bullets to the skills section: ${extra.slice(0, 8).join(', ')}.`);
  if (dropped.length) notes.push(`Removed non-technical items from skills: ${dropped.join(', ')}.`);

  const dedupe = (a) => { const out = []; for (const x of a) if (!out.some((y) => sim(x, y) >= 0.8)) out.push(x); return out; };
  r.achievements = dedupe(r.achievements.map((x) => x.replace(/\.$/, '')));
  r.certifications = dedupe(r.certifications);
  let n = 0;
  for (const e of r.experience) e.id = `e${++n}`;
  n = 0; for (const e of r.projects) e.id = `p${++n}`;
  n = 0; for (const e of r.education) e.id = `ed${++n}`;
  n = 0; for (const e of r.leadership) e.id = `l${++n}`;
  r.meta.notes.push(...notes);
  return r;
}
