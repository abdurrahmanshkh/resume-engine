import { coerceResume } from '../schema.js';

const STOP = new Set('the and for with of in to a an on at by from as is are was were this that using used use'.split(' '));
const toks = (s) => new Set((String(s ?? '').toLowerCase().match(/[a-z0-9+#.]+/g) || []).filter((w) => !STOP.has(w)));
export function sim(a, b) {
  const A = toks(a), B = toks(b);
  if (!A.size || !B.size) return 0;
  let i = 0; for (const x of A) if (B.has(x)) i++;
  return i / (A.size + B.size - i);
}
const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9.]/g, '');
const numOf = (s) => (String(s).match(/\d+(?:\.\d+)?/) || [])[0];

function scalar(conflicts, entity, field, a, b, { numeric = false } = {}) {
  if (!b) return a || '';
  if (!a) return b;
  const same = numeric ? numOf(a) === numOf(b) : norm(a) === norm(b);
  if (!same) conflicts.push({ entity, field, kept: b, replaced: a, reason: 'your extra context differs from the old resume; the context was used' });
  return b;
}
function mergeBullets(a, b) {
  const out = [...a];
  for (const x of b) {
    const i = out.findIndex((y) => sim(x, y) >= 0.6);
    if (i < 0) out.push(x); else if (x.length > out[i].length) out[i] = x;
  }
  return out;
}
const union = (a, b, thr = 0.8) => { const out = [...a]; for (const x of b) if (!out.some((y) => sim(x, y) >= thr || norm(x) === norm(y))) out.push(x); return out; };

function mergeList(a, b, matcher, mergeOne) {
  const out = a.map((x) => ({ ...x }));
  for (const y of b) {
    const i = out.findIndex((x) => matcher(x, y));
    if (i >= 0) out[i] = mergeOne(out[i], y); else out.push({ ...y });
  }
  return out;
}

/** Merge the user's extra context into the resume parsed from the PDF. Context wins on conflicts; every conflict is reported. */
export function mergeResumes(base, ctx) {
  const conflicts = [];
  const r = coerceResume(base);
  const c = coerceResume(ctx);
  for (const f of ['name', 'headline', 'email', 'phone', 'location']) r.basics[f] = scalar(conflicts, 'contact', f, r.basics[f], c.basics[f]);
  const seen = new Set(r.basics.links.map((l) => norm(l.url).replace(/^https?(www)?/, '')));
  for (const l of c.basics.links) if (!seen.has(norm(l.url).replace(/^https?(www)?/, ''))) r.basics.links.push(l);
  if (c.summary) r.summary = c.summary;

  r.experience = mergeList(r.experience, c.experience,
    (x, y) => {
      const company = sim(x.company, y.company) >= 0.6 || (x.company && y.company && (norm(x.company).includes(norm(y.company)) || norm(y.company).includes(norm(x.company))));
      const datesOk = !x.start || !y.start || norm(x.start) === norm(y.start);
      const titleOk = !x.title || !y.title || sim(x.title, y.title) >= 0.2 || norm(x.start) === norm(y.start);
      return company && titleOk && (datesOk || (norm(x.company) === norm(y.company) && sim(x.title, y.title) >= 0.5));
    },
    (x, y) => ({ ...x, title: scalar(conflicts, `experience: ${x.company}`, 'title', x.title, y.title), location: x.location || y.location, start: scalar(conflicts, `experience: ${x.company}`, 'start', x.start, y.start), end: scalar(conflicts, `experience: ${x.company}`, 'end', x.end, y.end), bullets: mergeBullets(x.bullets, y.bullets), tech: union(x.tech, y.tech, 1) }));
  r.projects = mergeList(r.projects, c.projects, (x, y) => sim(x.name, y.name) >= 0.6 || norm(x.name) === norm(y.name),
    (x, y) => ({ ...x, tech: union(x.tech, y.tech, 1), link: x.link || y.link, date: x.date || y.date, bullets: mergeBullets(x.bullets, y.bullets) }));
  r.education = mergeList(r.education, c.education, (x, y) => (x.institution && y.institution && sim(x.institution, y.institution) >= 0.6) || (x.degree && y.degree && sim(x.degree, y.degree) >= 0.7),
    (x, y) => ({ ...x, institution: x.institution || y.institution, degree: x.degree || y.degree, location: x.location || y.location, start: x.start || y.start, end: scalar(conflicts, `education: ${x.institution || x.degree}`, 'end', x.end, y.end), grade: scalar(conflicts, `education: ${x.institution || x.degree}`, 'grade', x.grade, y.grade, { numeric: true }), details: union(x.details, y.details) }));
  r.leadership = mergeList(r.leadership, c.leadership, (x, y) => sim(x.org, y.org) >= 0.6, (x, y) => ({ ...x, role: x.role || y.role, bullets: mergeBullets(x.bullets, y.bullets) }));

  const bycat = new Map(r.skills.map((g) => [g.category.toLowerCase(), g]));
  for (const g of c.skills) { const k = g.category.toLowerCase(); if (bycat.has(k)) bycat.get(k).items = union(bycat.get(k).items, g.items, 1); else { const ng = { ...g }; r.skills.push(ng); bycat.set(k, ng); } }
  r.achievements = union(r.achievements, c.achievements);
  r.certifications = union(r.certifications, c.certifications);
  r.schoolMarks = union(r.schoolMarks, c.schoolMarks, 1);
  r.languages = union(r.languages, c.languages, 1);
  r.interests = union(r.interests, c.interests, 1);
  r.meta.conflicts.push(...conflicts);
  return { resume: r, conflicts };
}
