// Text sanitising for the PDF writer (standard PDF fonts only cover WinAnsi) + display helpers.
const WIN_EXTRA = new Set('\u20AC\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\u017D\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\u017E\u0178'.split(''));
export function sanitize(text, { avoidEmDash = true, unicode = false, keepEdges = false } = {}) {
  let s = String(text ?? '').normalize('NFC')
    .replace(/[\u2018\u2019\u201B]/g, "'").replace(/[\u201C\u201D\u201F]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, '-').replace(/\u2026/g, '...').replace(/\u2192/g, '->').replace(/\u00D7/g, 'x')
    .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, ' ').replace(/[\u{1F000}-\u{1FFFF}\u2600-\u27BF]/gu, '');
  if (!avoidEmDash) s = s.replace(/ - /g, ' \u2013 ');
  if (!unicode) s = [...s].map((c) => { const n = c.codePointAt(0); if (n <= 0xFF && n >= 0x20 || c === '\n') return c; if (WIN_EXTRA.has(c)) return c; const d = c.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); return d.length === 1 && d.charCodeAt(0) < 0x100 ? d : ''; }).join('');
  s = s.replace(/\s{2,}/g, ' ');
  return keepEdges ? s : s.trim();
}
export const displayUrl = (u) => String(u).replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '');
export const hrefOf = (u) => (/^(https?:|mailto:|tel:)/i.test(u) ? u : `https://${u}`);
