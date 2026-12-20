import { extractSkills, lookupSkill } from '../knowledge/skills.js';

export const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const PHONE_RE = /(?<![\w@.])(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?)?\d[\d\s.-]{7,15}\d(?![\w])/g;
const TLDS = 'com|org|net|io|dev|app|me|in|co|ai|tech|xyz|edu|us|uk|page|site|online|cloud';
const KNOWN_HOSTS = /(linkedin\.com|github\.com|gitlab\.com|behance\.net|dribbble\.com|medium\.com|kaggle\.com|leetcode\.com|codeforces\.com|hackerrank\.com|stackoverflow\.com|twitter\.com|x\.com|vercel\.app|netlify\.app|pages\.dev|github\.io|streamlit\.app|onrender\.com|web\.app)/i;
const URL_RE = new RegExp(`(?<![@\\w.-])(?:https?:\\/\\/)?(?:www\\.)?[a-z0-9][a-z0-9-]*(?:\\.[a-z0-9-]+)*\\.(?:${TLDS})(?:\\/[^\\s,;|)\\]>]*)?`, 'gi');
const TITLE_WORDS = /\b(engineer|developer|programmer|analyst|scientist|architect|designer|manager|consultant|intern|lead|specialist|administrator|researcher|officer|associate|student|fresher|graduate|technologist)\b/i;

export function cleanUrl(u) {
  return String(u).replace(/[.,;:]+$/, '').replace(/\/$/, '');
}
export function labelUrl(u) {
  if (/linkedin\.com/i.test(u)) return 'linkedin';
  if (/github\.com|gitlab\.com/i.test(u)) return /gitlab/i.test(u) ? 'gitlab' : 'github';
  if (/leetcode|codeforces|hackerrank|kaggle|stackoverflow|medium\.com|behance|dribbble/i.test(u)) return 'profile';
  return 'portfolio';
}
export const hrefOf = (u) => (/^https?:\/\//i.test(u) ? u : `https://${u}`);

export function findEmails(text) { return [...new Set(String(text).match(EMAIL_RE) || [])]; }
export function findPhones(text) {
  const out = [];
  for (const m of String(text).matchAll(PHONE_RE)) {
    const digits = m[0].replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 13) continue;
    if (/^(?:19|20)\d{2}\s*[-\u2013]\s*(?:19|20)\d{2}/.test(m[0].trim())) continue; // year ranges
    out.push(m[0].trim().replace(/\s{2,}/g, ' '));
  }
  return [...new Set(out)];
}
export function findUrls(text) {
  const emails = findEmails(text);
  let t = String(text);
  for (const e of emails) t = t.split(e).join(' ');
  const out = [];
  for (const m of t.matchAll(URL_RE)) {
    const u = cleanUrl(m[0]);
    if (/^\d+(\.\d+)+$/.test(u) || lookupSkill(u)) continue;
    if (/\.(?:io|ai|me|co|tech)$/i.test(u) && !/^https?:|^www\./i.test(u) && !KNOWN_HOSTS.test(u) && !/\//.test(u)) continue;
    if (!/^https?:|^www\./i.test(u) && !KNOWN_HOSTS.test(u) && !/\//.test(u) && !new RegExp(`\\.(?:${TLDS})$`, 'i').test(u)) continue;
    out.push(u);
  }
  return [...new Set(out)];
}

const NOT_NAME = /resume|curriculum|vitae|cv\b|profile|summary|objective|contact|email|phone|address|portfolio|linkedin|github/i;
export function guessName(lines) {
  // lines: header lines (text,size). Prefer the largest-font line that looks like a person name.
  let best = null;
  for (const l of lines.slice(0, 8)) {
    const t = l.text.replace(/[|•·]/g, ' ').trim();
    if (!t || NOT_NAME.test(t) || /\d|@/.test(t)) continue;
    const words = t.split(/\s+/);
    if (words.length < 2 || words.length > 5) continue;
    if (!words.every((w) => /^[A-Za-z][A-Za-z.'-]*$/.test(w))) continue;
    if (TITLE_WORDS.test(t) && words.length > 3) continue;
    const score = (l.size || 10) * 10 + (l.bold ? 5 : 0) - lines.indexOf(l);
    if (!best || score > best.score) best = { text: titleCaseName(t), score };
  }
  return best ? best.text : '';
}
function titleCaseName(t) {
  const letters = t.replace(/[^A-Za-z]/g, '');
  if (letters && letters === letters.toUpperCase()) return t.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
  return t;
}

export function parseContact(headerLines, annotationLinks = []) {
  const text = headerLines.map((l) => l.text).join('\n');
  const emails = findEmails(text);
  const phones = findPhones(text);
  const urls = findUrls(text);
  const links = [];
  const seen = new Set();
  const add = (u, label) => { const k = u.toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''); if (!seen.has(k)) { seen.add(k); links.push({ label: label || labelUrl(u), url: cleanUrl(u) }); } };
  for (const a of annotationLinks) if (!/^mailto:|^tel:/i.test(a.url)) add(a.url);
  for (const u of urls) add(u);
  // location: header segment without email/phone/url that has a comma and letters
  let location = '';
  let headline = '';
  for (const l of headerLines) {
    for (const seg of l.text.split(/\s*[|•·\u2022\u25cf]\s*|\s{3,}/)) {
      const s = seg.trim();
      if (!s || EMAIL_RE.test(s) || /\d{6,}/.test(s) || findUrls(s).length) { EMAIL_RE.lastIndex = 0; continue; }
      EMAIL_RE.lastIndex = 0;
      if (!location && /^[A-Z][A-Za-z .'-]+,\s*[A-Z][A-Za-z .'-]+(?:,\s*[A-Z][A-Za-z .'-]+)?$/.test(s) && !TITLE_WORDS.test(s)) location = s;
      else if (!headline && TITLE_WORDS.test(s) && s.split(/\s+/).length <= 6 && !/^\W*(?:summary|profile)/i.test(s) && !s.includes(':')) headline = s;
    }
  }
  const name = guessName(headerLines);
  return { name, headline, email: emails[0] || '', phone: phones[0] || '', location, links };
}
export { extractSkills };
