import { extractPdf } from '../ingest/pdfText.js';
import { ruleParse } from '../parse/ruleParser.js';
import { coverage } from '../quality/jdMatch.js';

/**
 * Round-trip ATS verification: re-open the PDF we just wrote with an independent text extractor (the same kind of
 * parser an ATS uses), run the resume parser on it, and compare with what we meant to write.
 */
export async function verifyPdf(buffer, r, { keywords = [], expectedLinks = 0 } = {}) {
  const ex = await extractPdf(buffer);
  const parsed = ruleParse(ex);
  const pr = parsed.resume;
  const text = ex.text;
  const checks = [];
  const add = (id, weight, pass, detail) => checks.push({ id, weight, pass: !!pass, detail });

  add('one_page', 15, ex.numPages === 1, `${ex.numPages} page(s)`);
  add('single_column', 8, ex.columns === 1, ex.columns === 1 ? 'single column reading order' : 'multi-column layout detected');
  add('text_layer', 8, !ex.scanned && ex.chars > 400, `${ex.chars} extractable characters`);
  add('contact_name', 5, !r.basics.name || pr.basics.name.toLowerCase() === r.basics.name.toLowerCase(), `parsed name: "${pr.basics.name}"`);
  add('contact_email', 6, !r.basics.email || pr.basics.email === r.basics.email, `parsed email: "${pr.basics.email}"`);
  add('contact_phone', 4, !r.basics.phone || pr.basics.phone.replace(/\D/g, '') === r.basics.phone.replace(/\D/g, ''), `parsed phone: "${pr.basics.phone}"`);
  const expected = ['skills', 'experience', 'projects', 'education'].filter((k) => (k === 'skills' ? r.skills.length : k === 'education' ? r.education.length : r[k].length));
  const found = new Set(parsed.sections.map((s) => s.key));
  const missing = expected.filter((k) => !found.has(k));
  add('standard_headings', 12, !missing.length, missing.length ? `headings not recognised: ${missing.join(', ')}` : 'all section headings recognised');
  add('experience_roundtrip', 10, pr.experience.length === r.experience.length && pr.experience.every((e, i) => e.company.toLowerCase() === r.experience[i].company.toLowerCase() || !r.experience[i].company), `parsed ${pr.experience.length}/${r.experience.length} roles with company and dates`);
  add('dates_roundtrip', 6, pr.experience.every((e, i) => !r.experience[i] || (e.start === r.experience[i].start)), 'start dates parsed back correctly');
  const bulletsIn = [...r.experience, ...r.projects].reduce((n, e) => n + e.bullets.length, 0);
  const bulletsOut = [...pr.experience, ...pr.projects].reduce((n, e) => n + e.bullets.length, 0);
  add('bullets_roundtrip', 8, bulletsIn === bulletsOut, `${bulletsOut}/${bulletsIn} bullets recovered`);
  const anchors = [r.basics.name, ...r.experience.map((e) => e.company), ...r.projects.map((p) => p.name), ...r.education.map((e) => e.institution)].filter(Boolean);
  let pos = -1, ordered = true;
  for (const a of anchors) { const i = text.indexOf(a, pos + 1); if (i < 0 || i < pos) { ordered = false; break; } pos = i; }
  add('reading_order', 8, ordered, ordered ? 'content is extracted in the intended order' : 'extraction order differs from the intended order');
  add('clean_characters', 4, !/[\uFFFD\uE000-\uF8FF\u0000-\u0008]/.test(text), 'no unreadable glyphs');
  add('links', 3, ex.links.length >= expectedLinks, `${ex.links.length} clickable link(s), expected ${expectedLinks}`);
  const words = (text.match(/\S+/g) || []).length;
  add('length', 3, words >= 220 && words <= 720, `${words} words`);
  let jd = null;
  if (keywords.length) { jd = coverage(r, keywords); add('jd_keyword_coverage', 0, jd.score >= 55, `${jd.score}% of job-description keywords (weighted) are present`); }
  const total = checks.reduce((n, c) => n + c.weight, 0);
  const got = checks.reduce((n, c) => n + (c.pass ? c.weight : 0), 0);
  return { score: Math.round((got / total) * 100), checks, words, pages: ex.numPages, jd, parsedBack: { experience: pr.experience.length, projects: pr.projects.length, education: pr.education.length } };
}
