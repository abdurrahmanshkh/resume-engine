import { extractSkills, lookupSkill } from '../knowledge/skills.js';

const MULT = { k: 1e3, m: 1e6, b: 1e9, lakh: 1e5, crore: 1e7, x: 1 };
const NUM_RE = /(?<![\w.])[$\u20B9\u20AC\u00A3]?\s?(\d[\d,]*(?:\.\d+)?)\s?(%|k\b|m\b|b\b|lakh|crore|x\b)?\+?/gi;

/** Extract numeric claims: [{raw, value, pct}] (years and tiny integers are ignored by the checker). */
export function numberTokens(text) {
  const out = [];
  for (const m of String(text).matchAll(NUM_RE)) {
    const unit = (m[2] || '').toLowerCase();
    let value = parseFloat(m[1].replace(/,/g, ''));
    if (Number.isNaN(value)) continue;
    if (unit && MULT[unit]) value *= MULT[unit];
    out.push({ raw: m[0].trim(), value, pct: unit === '%' });
  }
  return out;
}
const key = (n) => `${+n.value.toFixed(4)}${n.pct ? '%' : ''}`;
const isFree = (n) => (!n.pct && n.value <= 10) || (n.value >= 1900 && n.value <= 2100 && !n.pct) || n.raw.includes('/') ;

/** Build a fact ledger from every text the user actually provided (old resume + context). */
export function buildLedger(texts) {
  const nums = new Set(), skills = new Set(), words = new Set();
  for (const t of texts.filter(Boolean)) {
    for (const n of numberTokens(t)) { nums.add(key(n)); nums.add(String(+n.value.toFixed(4))); }
    for (const s of extractSkills(t)) skills.add(s.name);
    for (const w of t.toLowerCase().match(/[a-z][a-z+#.-]{2,}/g) || []) words.add(w);
  }
  return { nums, skills, words };
}

/** Returns problems with `text` relative to the ledger. Numbers and technologies must be traceable to the source. */
export function checkGrounding(text, ledger) {
  const problems = [];
  for (const n of numberTokens(text)) {
    if (isFree(n)) continue;
    if (!ledger.nums.has(key(n)) && !ledger.nums.has(String(+n.value.toFixed(4)))) problems.push(`number "${n.raw}" is not in the source`);
  }
  for (const s of extractSkills(text)) {
    if (!ledger.skills.has(s.name) && !s.aliases.some((a) => ledger.words.has(a.toLowerCase())) && !ledger.words.has(s.name.toLowerCase()))
      problems.push(`technology "${s.name}" is not in the source`);
  }
  return problems;
}
export const isKnownSkill = (x) => !!lookupSkill(x);
