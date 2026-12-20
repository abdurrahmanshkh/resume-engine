import { PAST, BASE_FROM_PAST, ACTION_VERBS, ACTION_VERBS_PAST, WEAK_OPENERS, BUZZWORDS, FILLERS } from '../knowledge/verbs.js';
import { stripBullet, capitalizeFirst, tidyPunctuation } from '../ingest/normalize.js';
import { numberTokens } from './grounding.js';

const firstWord = (s) => (s.match(/^[A-Za-z][A-Za-z'-]*/) || [''])[0];
export function gerundToBase(w) {
  const l = w.toLowerCase();
  if (!l.endsWith('ing')) return null;
  const stem = l.slice(0, -3);
  const cands = [stem, stem + 'e', stem.slice(0, -1)];
  return cands.find((c) => PAST[c]) || null;
}
export function toBase(w) {
  const l = w.toLowerCase();
  if (PAST[l]) return l;
  if (BASE_FROM_PAST[l]) return BASE_FROM_PAST[l];
  return gerundToBase(l);
}
const matchCase = (w) => w[0].toUpperCase() + w.slice(1);

/** Lint one bullet. Returns issues with severity and a 0-100 quality score. */
export function lintBullet(raw, { current = false, maxChars = 140 } = {}) {
  const text = stripBullet(String(raw)).trim();
  const issues = [];
  const w = firstWord(text);
  const wl = w.toLowerCase();
  if (/^(i|we|my)\b/i.test(text)) issues.push({ code: 'first_person', sev: 2, msg: 'Starts with a pronoun.' });
  if (WEAK_OPENERS.some(([re]) => re.test(text))) issues.push({ code: 'weak_opener', sev: 2, msg: 'Weak opener ("responsible for", "worked on", "helped").' });
  const isVerb = ACTION_VERBS.has(wl) || ACTION_VERBS_PAST.has(wl);
  if (!isVerb) issues.push({ code: 'no_action_verb', sev: 1, msg: 'Does not start with a strong action verb.' });
  else if (current && ACTION_VERBS_PAST.has(wl) && !ACTION_VERBS.has(wl)) issues.push({ code: 'tense', sev: 1, msg: 'Current role should use present tense.' });
  else if (!current && ACTION_VERBS.has(wl) && !ACTION_VERBS_PAST.has(wl)) issues.push({ code: 'tense', sev: 1, msg: 'Past role should use past tense.' });
  if (text.length > maxChars) issues.push({ code: 'too_long', sev: 1, msg: `Longer than ${maxChars} characters (will wrap to 2+ lines).` });
  if (text.length < 28) issues.push({ code: 'too_short', sev: 1, msg: 'Too short to carry meaning.' });
  if (BUZZWORDS.some((b) => text.toLowerCase().includes(b))) issues.push({ code: 'buzzword', sev: 2, msg: 'Contains an empty buzzword.' });
  if (/\betc\.?$/i.test(text)) issues.push({ code: 'vague', sev: 1, msg: 'Ends with "etc".' });
  const hasMetric = numberTokens(text).some((n) => n.value > 10 || n.pct);
  if (!hasMetric) issues.push({ code: 'no_metric', sev: 0, msg: 'No quantified result (add one only if it is true).' });
  const score = Math.max(0, 100 - issues.reduce((n, i) => n + i.sev * 12, 0));
  return { text, issues, score, hasMetric };
}

/** Same-verb repetition inside one entry. */
export function repeatedVerbs(bullets) {
  const seen = new Map();
  for (const b of bullets) { const v = toBase(firstWord(stripBullet(b))) || firstWord(stripBullet(b)).toLowerCase(); seen.set(v, (seen.get(v) || 0) + 1); }
  return [...seen.entries()].filter(([, n]) => n > 1).map(([v]) => v);
}

/**
 * Deterministic clean-up (the engine's offline path and the AI fallback): strips bullets/pronouns/filler, upgrades weak
 * openers, fixes tense and capitalisation, normalises the ending punctuation. Never adds facts.
 */
export function fixBullet(raw, { current = false, period = true } = {}) {
  let t = tidyPunctuation(stripBullet(String(raw)).replace(/\s+/g, ' '));
  t = t.replace(/^(?:i|we)\s+(?:have\s+|had\s+|am\s+|was\s+)?/i, '').replace(/\bmy\b/gi, 'the');
  // "Responsible for developing X" -> "Develop X"
  const rf = t.match(/^(?:was\s+|were\s+)?(?:responsible\s+for|in\s+charge\s+of|tasked\s+with|involved\s+in|participated\s+in|worked\s+on|working\s+on|helped\s+(?:to\s+|in\s+|with\s+)?|assisted\s+(?:in|with)\s+)\s*(\w+ing)\b\s*(.*)$/i);
  if (rf && gerundToBase(rf[1])) {
    const base = gerundToBase(rf[1]);
    t = `${current ? matchCase(base) : matchCase(PAST[base])} ${rf[2]}`;
  } else {
    for (const [re, rep] of WEAK_OPENERS) if (re.test(t)) { t = t.replace(re, rep); break; }
  }
  for (const [re, rep] of FILLERS) t = t.replace(re, rep);
  t = capitalizeFirst(t.trim());
  const w = firstWord(t), base = toBase(w);
  if (base && !/ing$/i.test(w)) t = (current ? matchCase(base) : matchCase(PAST[base])) + t.slice(w.length);
  else if (base && /ing$/i.test(w)) t = (current ? matchCase(base) : matchCase(PAST[base])) + t.slice(w.length);
  // keep coordinated verbs in the same tense: "Migrate X and wrote Y" -> "Migrate X and write Y"
  t = t.replace(/\b(and|then)\s+([a-z]+)\b/g, (m0, conj, v) => {
    const b = toBase(v);
    if (!b || /ing$/.test(v)) return m0;
    return `${conj} ${current ? b : PAST[b]}`;
  });
  t = t.replace(/\s{2,}/g, ' ').replace(/[;,:\s]+$/, '');
  t = t.replace(/[.]+$/, '');
  return period ? `${t}.` : t;
}
