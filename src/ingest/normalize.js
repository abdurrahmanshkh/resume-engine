const BULLET_CHARS = '\u2022\u25CF\u25AA\u25A0\u25E6\u25CB\u25C6\u25BA\u27A2\u2713\u2714\u2023\u2043\u00B7\u2219\u25AB\u25B8\u25B6\u27A4\u2192\u2756\u2605\u2606\u25C7\u00BB';
const BULLET_RE = new RegExp(`^\\s*(?:[${BULLET_CHARS}]|[-\u2013\u2014*+](?=\\s)|\\(?\\d{1,2}[.)](?=\\s)|[a-z][.)](?=\\s))\\s*`);
export const isBulletLine = (s) => new RegExp(`^\\s*(?:[${BULLET_CHARS}]|[-\u2013\u2014*](?=\\s))`).test(s);
export const stripBullet = (s) => s.replace(BULLET_RE, '').trim();

export function normalizeText(s) {
  return String(s ?? '')
    .normalize('NFKC')
    .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, '')
    .replace(/[\uE000-\uF8FF]/g, ' ') // private-use icon-font glyphs (phone/email icons)
    .replace(/[\u2018\u2019\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201F]/g, '"')
    .replace(/\u00A0/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/** Join lines inside a block: fixes hyphenation and collapses whitespace. */
export function joinWrapped(parts) {
  let out = '';
  for (const p of parts.map((x) => x.trim()).filter(Boolean)) {
    if (!out) out = p;
    else if (/[a-z]-$/.test(out) && /^[a-z]/.test(p)) out = out.slice(0, -1) + p;
    else out += ' ' + p;
  }
  return out;
}

export function capitalizeFirst(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }
export function tidyPunctuation(s) {
  return s.replace(/\s+([,.;:!?])/g, '$1').replace(/([,;:])(?=[^\s\d])/g, '$1 ').replace(/\s{2,}/g, ' ').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').trim();
}
