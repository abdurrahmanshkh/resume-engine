import { isCurrent } from '../schema.js';
const rng = (s, e) => [s, isCurrent(e) ? 'Present' : e].filter(Boolean).join(' - ');

/** Plain-text export: the same content as the PDF, in the order ATS portals paste it into text boxes. */
export function resumeToText(r) {
  const L = [];
  L.push(r.basics.name, [r.basics.location, r.basics.phone, r.basics.email].filter(Boolean).join(' | '), r.basics.links.map((l) => l.url).join(' | '), '');
  if (r.summary) L.push('SUMMARY', r.summary, '');
  if (r.skills.length) { L.push('TECHNICAL SKILLS'); for (const g of r.skills) L.push(`${g.category ? `${g.category}: ` : ''}${g.items.join(', ')}`); L.push(''); }
  if (r.experience.length) { L.push('WORK EXPERIENCE'); for (const e of r.experience) { L.push(`${e.company} | ${e.title} | ${[e.location, rng(e.start, e.end)].filter(Boolean).join(' | ')}`); for (const b of e.bullets) L.push(`- ${b}`); } L.push(''); }
  if (r.projects.length) { L.push('PROJECTS'); for (const p of r.projects) { L.push(`${p.name}${p.tech.length ? ` | ${p.tech.join(', ')}` : ''}${p.link ? ` | ${p.link}` : ''}`); for (const b of p.bullets) L.push(`- ${b}`); } L.push(''); }
  if (r.education.length) { L.push('EDUCATION'); for (const e of r.education) L.push(`${e.institution} | ${e.degree}${e.grade ? `, ${e.grade}` : ''} | ${rng(e.start, e.end)}`); if (r.schoolMarks.length) L.push(r.schoolMarks.join(', ')); L.push(''); }
  if (r.leadership.length) { L.push('LEADERSHIP AND COMMUNITY'); for (const l of r.leadership) L.push(`- ${[l.role, l.org].filter(Boolean).join(', ')}${l.bullets.length ? `: ${l.bullets.join(' ')}` : ''}`); L.push(''); }
  if (r.achievements.length || r.certifications.length) { L.push('ACHIEVEMENTS AND CERTIFICATIONS'); for (const a of r.achievements) L.push(`- ${a}`); if (r.certifications.length) L.push(`- Certifications: ${r.certifications.join('; ')}`); }
  return L.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
