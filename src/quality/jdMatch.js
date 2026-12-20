import { extractSkills } from '../knowledge/skills.js';

const STOP = new Set('a an the and or of to in for on with at by from as is are be this that will you we our your their it its them these those who which what when where how not but if than then also such per via using use used into over under across within including etc ability strong good excellent knowledge understanding experience years year work working team role responsibilities requirements preferred required plus must should can able looking join company candidate position job'.split(' '));

export function extractJdKeywords(jd) {
  if (!jd) return [];
  const kw = new Map();
  const add = (term, w, kind) => { const k = term.toLowerCase(); const cur = kw.get(k); if (!cur || cur.weight < w) kw.set(k, { term, weight: w, kind }); };
  for (const s of extractSkills(jd)) add(s.name, 3, 'skill');
  const words = (jd.toLowerCase().match(/[a-z][a-z+#.-]{2,}/g) || []).filter((w) => !STOP.has(w));
  const freq = new Map();
  for (const w of words) freq.set(w, (freq.get(w) || 0) + 1);
  for (let i = 0; i < words.length - 1; i++) { const bg = `${words[i]} ${words[i + 1]}`; freq.set(bg, (freq.get(bg) || 0) + 1); }
  for (const [t, n] of freq) if (n >= 2 && t.length > 4 && !kw.has(t)) add(t, Math.min(2, 0.5 + n * 0.25), 'phrase');
  return [...kw.values()].sort((a, b) => b.weight - a.weight).slice(0, 60);
}

export const resumeText = (r) => [r.summary, ...r.skills.flatMap((g) => g.items), ...r.experience.flatMap((e) => [e.title, e.company, ...e.bullets, ...e.tech]), ...r.projects.flatMap((p) => [p.name, ...p.tech, ...p.bullets]), ...r.education.map((e) => `${e.degree} ${e.institution}`), ...r.achievements, ...r.certifications, ...r.leadership.flatMap((l) => [l.role, l.org, ...l.bullets])].join(' \n ');

export function relevance(text, keywords) {
  if (!keywords.length) return 0;
  const t = ` ${text.toLowerCase()} `;
  return keywords.reduce((n, k) => n + (t.includes(k.term.toLowerCase()) ? k.weight : 0), 0);
}
export function coverage(resume, keywords) {
  const text = resumeText(resume).toLowerCase();
  const matched = [], missing = [];
  for (const k of keywords) (text.includes(k.term.toLowerCase()) ? matched : missing).push(k.term);
  const total = keywords.reduce((n, k) => n + k.weight, 0) || 1;
  const got = keywords.filter((k) => text.includes(k.term.toLowerCase())).reduce((n, k) => n + k.weight, 0);
  return { score: Math.round((got / total) * 100), matched, missing };
}
