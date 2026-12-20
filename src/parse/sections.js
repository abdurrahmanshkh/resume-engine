import { isBulletLine } from '../ingest/normalize.js';

export const SECTION_KEYS = {
  summary: ['summary', 'professional summary', 'career summary', 'profile', 'professional profile', 'objective', 'career objective', 'about me', 'about', 'overview', 'personal statement'],
  experience: ['experience', 'work experience', 'professional experience', 'work history', 'employment', 'employment history', 'career history', 'internships', 'internship experience', 'industry experience', 'relevant experience'],
  projects: ['projects', 'academic projects', 'personal projects', 'selected projects', 'key projects', 'technical projects', 'project work', 'portfolio'],
  education: ['education', 'academic background', 'academics', 'academic qualification', 'academic qualifications', 'qualifications', 'educational qualifications', 'educational background', 'scholastic record'],
  skills: ['skills', 'technical skills', 'key skills', 'core skills', 'core competencies', 'competencies', 'technologies', 'tech stack', 'skill set', 'technical proficiency', 'areas of expertise', 'expertise', 'tools and technologies'],
  certifications: ['certifications', 'certificates', 'certification', 'licenses', 'licenses and certifications', 'courses', 'training', 'courses and certifications', 'online courses'],
  achievements: ['achievements', 'awards', 'honors', 'honours', 'accomplishments', 'awards and achievements', 'recognition', 'extracurricular', 'extracurricular activities', 'extra curricular', 'activities', 'co-curricular'],
  leadership: ['leadership', 'leadership and community', 'volunteering', 'volunteer experience', 'community', 'community involvement', 'positions of responsibility', 'responsibilities', 'organizations', 'leadership experience', 'social work'],
  publications: ['publications', 'research', 'research papers', 'papers'],
  languages: ['languages', 'language proficiency', 'spoken languages'],
  interests: ['interests', 'hobbies', 'hobbies and interests', 'personal interests'],
  references: ['references'],
};
const ALIAS = [];
for (const [key, list] of Object.entries(SECTION_KEYS)) for (const a of list) ALIAS.push({ key, a, words: a.split(' ').length });
ALIAS.sort((x, y) => y.a.length - x.a.length);

const VOCAB = new Set(['and', ...ALIAS.flatMap((x) => x.a.split(' '))]);
const cleanHeading = (t) => t.toLowerCase().replace(/[^a-z&\s/-]/g, ' ').replace(/\s*&\s*|\s+\/\s+/g, ' and ').replace(/\s+/g, ' ').trim();

/** Returns { key, also[] } if the line is a section heading, else null. */
export function matchHeading(line, { bodySize = 10 } = {}) {
  const raw = (line.text ?? line).trim();
  if (!raw || raw.length > 60 || isBulletLine(raw) || /[.!?]$/.test(raw)) return null;
  if (/:\s*\S/.test(raw)) return null; // "Skills: Java, ..." is an inline label, not a heading
  if (/\d{4}/.test(raw) || /@/.test(raw) || raw.includes('\t')) return null;
  const t = cleanHeading(raw.replace(/:$/, ''));
  if (!t || t.split(' ').length > 6) return null;
  const hits = [];
  for (const { key, a } of ALIAS) {
    if (t === a || new RegExp(`(?:^| )${a.replace(/[-/]/g, '\\$&')}(?: |$)`).test(t)) { if (!hits.includes(key)) hits.push(key); }
  }
  if (!hits.length) return null;
  const upper = raw === raw.toUpperCase() && /[A-Z]/.test(raw);
  const styled = upper || line.emph || (line.size && line.size > bodySize * 1.04) || /:$/.test(raw);
  const exact = ALIAS.some((x) => x.a === t) || t.split(' ').every((w) => VOCAB.has(w));
  if (!styled && !exact) return null;
  // multi-key headings ("Achievements and Certifications"): order the keys by where their alias first appears
  const pos = (k) => Math.min(...SECTION_KEYS[k].map((a) => t.indexOf(a)).filter((i) => i >= 0));
  hits.sort((a, b) => pos(a) - pos(b));
  return { key: hits[0], also: hits.slice(1), title: raw.replace(/:$/, '') };
}

/** Split reading-order lines into a header block and sections. */
export function sectionize(lines, bodySize) {
  const header = [];
  const sections = [];
  let cur = null;
  for (const l of lines) {
    const h = matchHeading(l, { bodySize });
    if (h) { cur = { ...h, lines: [] }; sections.push(cur); continue; }
    (cur ? cur.lines : header).push(l);
  }
  return { header, sections };
}
