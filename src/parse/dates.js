const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const MON = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const YEAR = '(?:19|20)\\d{2}';
const DATE = `(?:${MON}\\.?,?\\s*(?:'\\d{2}|${YEAR})|(?:0?[1-9]|1[0-2])\\s*[\\/.-]\\s*${YEAR}|${YEAR})`;
const PRESENT = '(?:present|current(?:ly)?|ongoing|till\\s+date|to\\s+date|now|today)';
const SEP = '\\s*(?:-|\\u2013|\\u2014|\\u2212|to|until|till|through)\\s*';
export const RANGE_RE = new RegExp(`(?<![\\w])(${DATE})${SEP}(${DATE}|${PRESENT})(?![\\w])`, 'gi');
export const DATE_RE = new RegExp(`(?<![\\w])(?:${DATE}|${PRESENT})(?![\\w])`, 'gi');

export function parseDate(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  if (new RegExp(`^${PRESENT}$`, 'i').test(s)) return { present: true };
  let m = s.match(new RegExp(`^(${MON})\\.?,?\\s*(?:'(\\d{2})|(${YEAR}))$`, 'i'));
  if (m) {
    const mon = MONTHS[m[1].toLowerCase().slice(0, 3)];
    const y = m[3] ? +m[3] : 2000 + +m[2];
    return { y, m: mon };
  }
  m = s.match(new RegExp(`^(0?[1-9]|1[0-2])\\s*[\\/.-]\\s*(${YEAR})$`));
  if (m) return { y: +m[2], m: +m[1] };
  m = s.match(new RegExp(`^(${YEAR})$`));
  if (m) return { y: +m[1] };
  return null;
}

const MN = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function formatDate(d) {
  if (!d) return '';
  if (d.present) return 'Present';
  return d.m ? `${MN[d.m]} ${d.y}` : String(d.y);
}
export function formatRange(start, end) {
  const a = formatDate(start), b = formatDate(end);
  if (a && b) return a === b ? a : `${a} - ${b}`;
  return a || b || '';
}

/** Find date ranges (or single dates) in a string. Returns [{start,end,raw,index,length}] */
export function findDates(text) {
  const out = [];
  const used = [];
  for (const m of String(text).matchAll(RANGE_RE)) {
    const start = parseDate(m[1]), end = parseDate(m[2]);
    if (start && end) { out.push({ start, end, raw: m[0], index: m.index, length: m[0].length }); used.push([m.index, m.index + m[0].length]); }
  }
  for (const m of String(text).matchAll(DATE_RE)) {
    if (used.some(([a, b]) => m.index >= a && m.index < b)) continue;
    const d = parseDate(m[0]);
    if (d && !d.present) out.push({ start: d, end: null, raw: m[0], index: m.index, length: m[0].length, single: true });
  }
  return out.sort((a, b) => a.index - b.index);
}

export function stripDates(text) {
  let s = String(text);
  const found = findDates(s).sort((a, b) => b.index - a.index);
  for (const f of found) s = s.slice(0, f.index) + ' ' + s.slice(f.index + f.length);
  return s.replace(/ {2,}/g, ' ').replace(/\(\s*\)/g, '').trim();
}

export function monthIndex(d, fallbackNow = new Date()) {
  if (!d) return null;
  if (d.present) return fallbackNow.getFullYear() * 12 + fallbackNow.getMonth();
  return d.y * 12 + ((d.m || 6) - 1);
}
export function monthsBetween(start, end) {
  const a = monthIndex(start), b = monthIndex(end || start);
  return a == null || b == null ? null : Math.max(0, b - a);
}
