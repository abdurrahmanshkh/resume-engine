import { parseDate, monthIndex } from '../parse/dates.js';
import { isCurrent } from '../schema.js';
import { numberTokens } from '../quality/grounding.js';
import { BUZZWORDS } from '../knowledge/verbs.js';

export function workMonths(r) {
  const ivs = r.experience.map((e) => { const s = monthIndex(parseDate(e.start)); const en = isCurrent(e.end) ? monthIndex({ present: true }) : monthIndex(parseDate(e.end) || parseDate(e.start)); return s != null && en != null ? [s, Math.max(s, en)] : null; }).filter(Boolean).sort((a, b) => a[0] - b[0]);
  let total = 0, cur = null;
  for (const iv of ivs) { if (!cur || iv[0] > cur[1]) { if (cur) total += cur[1] - cur[0]; cur = [...iv]; } else cur[1] = Math.max(cur[1], iv[1]); }
  if (cur) total += cur[1] - cur[0];
  return total;
}
export const isInternTitle = (t) => /intern|trainee|apprentice/i.test(t || '');

export function summaryQuality(text) {
  const issues = [];
  if (!text) return { ok: false, issues: ['empty'] };
  if (/\b(I|my|me|we)\b/.test(text)) issues.push('first_person');
  if (BUZZWORDS.some((b) => text.toLowerCase().includes(b)) || /seeking|looking for|challenging (position|role)|reputed|utili[sz]e my/i.test(text)) issues.push('cliche_or_objective');
  if (text.length > 420) issues.push('too_long');
  return { ok: !issues.length, issues };
}

export function summaryFacts(r, { targetRole = '', keywords = [] } = {}) {
  const latest = r.experience[0];
  const months = workMonths(r);
  const edu = r.education[0];
  const skills = r.skills.flatMap((g) => g.items);
  const ranked = keywords.length ? [...skills].sort((a, b) => (keywords.some((k) => k.term.toLowerCase() === b.toLowerCase()) ? 1 : 0) - (keywords.some((k) => k.term.toLowerCase() === a.toLowerCase()) ? 1 : 0)) : skills;
  const notable = [...r.achievements, ...r.projects.flatMap((p) => p.bullets), ...r.experience.flatMap((e) => e.bullets)].filter((t) => numberTokens(t).some((n) => n.value > 10 || n.pct)).slice(0, 3);
  return {
    targetRole: targetRole || r.basics.headline || '',
    currentOrLatestRole: latest ? { title: latest.title, company: latest.company, current: isCurrent(latest.end) } : null,
    experience: { totalMonths: months, years: +(months / 12).toFixed(1), internshipCount: r.experience.filter((e) => isInternTitle(e.title)).length, rolesCount: r.experience.length },
    education: edu ? { degree: edu.degree, institution: edu.institution, endYear: (edu.end.match(/\d{4}/) || [])[0] || '', grade: edu.grade } : null,
    topSkills: ranked.slice(0, 8),
    notableAchievements: notable.concat(r.achievements.slice(0, 2)).slice(0, 3),
    projects: r.projects.slice(0, 3).map((p) => ({ name: p.name, tech: p.tech.slice(0, 4) })),
  };
}

/** Deterministic summary used when the AI is unavailable or its output fails validation. Only restates parsed facts. */
export function templateSummary(r, f) {
  const sk = f.topSkills.slice(0, 4);
  const skillStr = sk.length > 1 ? `${sk.slice(0, -1).join(', ')} and ${sk[sk.length - 1]}` : sk[0] || '';
  const parts = [];
  const role = f.currentOrLatestRole;
  if (role && role.title) {
    const where = role.company ? ` at ${role.company}` : '';
    const exp = f.experience.years >= 1 ? `${Math.floor(f.experience.years)}+ years` : f.experience.internshipCount ? `${f.experience.internshipCount} internship${f.experience.internshipCount > 1 ? 's' : ''}` : '';
    parts.push(`${role.title}${role.current ? where : ` (previously${where})`}${exp ? ` with ${exp} of experience` : ''}${skillStr ? ` in ${skillStr}` : ''}.`.replace('(previously)', ''));
  } else if (f.education) {
    const deg = f.education.degree || 'graduate';
    parts.push(`${deg}${f.education.institution ? ` graduate from ${f.education.institution}` : ''}${f.education.endYear ? ` (${f.education.endYear})` : ''}${skillStr ? ` skilled in ${skillStr}` : ''}.`);
  }
  if (f.projects.length) parts.push(`Built ${f.projects.slice(0, 2).map((p) => p.name).join(' and ')}${f.projects[0].tech.length ? ` using ${f.projects[0].tech.slice(0, 3).join(', ')}` : ''}.`);
  return parts.join(' ').replace(/\s{2,}/g, ' ');
}
