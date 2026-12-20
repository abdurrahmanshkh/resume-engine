// Canonical resume shape + JSON-Schema fragments for Gemini structured output (basic JSON-Schema subset only).
export const S = {
  str: (description = '') => ({ type: 'string', description }),
  num: (description = '') => ({ type: 'number', description }),
  bool: (description = '') => ({ type: 'boolean', description }),
  arr: (items, description = '') => ({ type: 'array', items, description }),
  obj: (properties, required = Object.keys(properties), description = '') => ({ type: 'object', properties, required, description }),
};

const link = S.obj({ label: S.str('linkedin | github | portfolio | other'), url: S.str() });
export const SCHEMAS = {
  basics: S.obj({ name: S.str(), headline: S.str('Professional headline or target title, empty if absent'), email: S.str(), phone: S.str(), location: S.str(), links: S.arr(link) }),
  skills: S.arr(S.obj({ category: S.str(), items: S.arr(S.str()) })),
  experience: S.arr(S.obj({
    company: S.str(), title: S.str(), location: S.str(), start: S.str('e.g. "Jun 2024" or "2024"'), end: S.str('e.g. "Dec 2024" or "Present"'),
    bullets: S.arr(S.str()), tech: S.arr(S.str('technologies explicitly named in the source')),
  })),
  projects: S.arr(S.obj({ name: S.str(), tech: S.arr(S.str()), link: S.str(), date: S.str(), bullets: S.arr(S.str()) })),
  education: S.arr(S.obj({ institution: S.str(), degree: S.str(), location: S.str(), start: S.str(), end: S.str(), grade: S.str(), details: S.arr(S.str()) })),
  leadership: S.arr(S.obj({ org: S.str(), role: S.str(), start: S.str(), end: S.str(), bullets: S.arr(S.str()) })),
  strings: S.arr(S.str()),
};

export const SECTION_SCHEMA = {
  experience: SCHEMAS.experience, projects: SCHEMAS.projects, education: SCHEMAS.education, skills: SCHEMAS.skills, leadership: SCHEMAS.leadership,
  achievements: SCHEMAS.strings, certifications: SCHEMAS.strings,
};

export const FULL_SCHEMA = S.obj({
  basics: SCHEMAS.basics, summary: S.str(), skills: SCHEMAS.skills, experience: SCHEMAS.experience, projects: SCHEMAS.projects,
  education: SCHEMAS.education, leadership: SCHEMAS.leadership, achievements: SCHEMAS.strings, certifications: SCHEMAS.strings,
  schoolMarks: SCHEMAS.strings,
});

export function emptyResume() {
  return {
    basics: { name: '', headline: '', email: '', phone: '', location: '', links: [] }, summary: '', skills: [], experience: [], projects: [],
    education: [], leadership: [], achievements: [], certifications: [], schoolMarks: [], languages: [], interests: [],
    meta: { sources: [], notes: [], dropped: [], conflicts: [] },
  };
}

const arr = (x) => (Array.isArray(x) ? x : []);
const str = (x) => (x == null ? '' : String(x).replace(/\s+/g, ' ').trim());
const strs = (x) => arr(x).map(str).filter(Boolean);
let _id = 0;
const nid = (p) => `${p}${++_id}`;

/** Coerce arbitrary (AI / parsed) data into the canonical shape. Never throws. */
export function coerceResume(d = {}) {
  const r = emptyResume();
  const b = d.basics || {};
  r.basics = { name: str(b.name), headline: str(b.headline), email: str(b.email), phone: str(b.phone), location: str(b.location),
    links: arr(b.links).map((l) => ({ label: str(l.label) || 'other', url: str(l.url) })).filter((l) => l.url) };
  r.summary = str(d.summary);
  r.skills = arr(d.skills).map((g) => ({ category: str(g.category) || 'Skills', items: strs(g.items) })).filter((g) => g.items.length);
  r.experience = arr(d.experience).map((e) => ({ id: e.id || nid('e'), company: str(e.company), title: str(e.title), location: str(e.location),
    start: str(e.start), end: str(e.end), bullets: strs(e.bullets), tech: strs(e.tech) })).filter((e) => e.company || e.title || e.bullets.length);
  r.projects = arr(d.projects).map((p) => ({ id: p.id || nid('p'), name: str(p.name), tech: strs(p.tech), link: str(p.link), date: str(p.date), bullets: strs(p.bullets) }))
    .filter((p) => p.name || p.bullets.length);
  r.education = arr(d.education).map((e) => ({ id: e.id || nid('ed'), institution: str(e.institution), degree: str(e.degree), location: str(e.location),
    start: str(e.start), end: str(e.end), grade: str(e.grade), details: strs(e.details) })).filter((e) => e.institution || e.degree);
  r.leadership = arr(d.leadership).map((l) => ({ id: l.id || nid('l'), org: str(l.org), role: str(l.role), start: str(l.start), end: str(l.end), bullets: strs(l.bullets) }))
    .filter((l) => l.org || l.role || l.bullets.length);
  r.achievements = strs(d.achievements);
  r.certifications = strs(d.certifications);
  r.schoolMarks = strs(d.schoolMarks);
  r.languages = strs(d.languages);
  r.interests = strs(d.interests);
  r.meta = { ...emptyResume().meta, ...(d.meta || {}) };
  return r;
}

export function isCurrent(end) { return /^(present|current|ongoing|now)$/i.test(str(end)); }
