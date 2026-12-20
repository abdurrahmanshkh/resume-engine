import { FILLERS } from '../knowledge/verbs.js';

const TRAILING_CLAUSE = /,\s*(?:ensuring|enabling|allowing|resulting in|which (?:helped|improved|ensured|enabled)|thereby|making it)\b[^.]*\.?$/i;
/**
 * Deterministic, meaning-preserving shortening. `fits(text)` tells when to stop; rules go from lossless to slightly lossy.
 * Returns {text, changed}. Never adds words, so it cannot introduce new facts.
 */
export function compress(text, fits) {
  let t = text.replace(/\.$/, '');
  const hadPeriod = text.endsWith('.');
  const out = (x) => (hadPeriod ? `${x.replace(/\.$/, '')}.` : x);
  if (fits(out(t))) return { text: out(t), changed: false };
  for (const [re, rep] of FILLERS) {
    const n = t.replace(re, rep).replace(/\s{2,}/g, ' ');
    if (n !== t) { t = n; if (fits(out(t))) return { text: out(t), changed: true }; }
  }
  const lossless = [[/\bapplication(s)?\b/gi, 'app$1'], [/\bapproximately\b/gi, '~'], [/\bmanagement\b/gi, 'mgmt'], [/\band\/or\b/gi, 'or']];
  for (const [re, rep] of lossless.slice(0, 1)) { const n = t.replace(re, rep); if (n !== t) { t = n; if (fits(out(t))) return { text: out(t), changed: true }; } }
  const n2 = t.replace(TRAILING_CLAUSE, '');
  if (n2 !== t && n2.length > 40) { t = n2; if (fits(out(t))) return { text: out(t), changed: true }; }
  const n3 = t.replace(/\s*\((?:[^()]{0,40})\)\s*$/, '');
  if (n3 !== t && n3.length > 40) { t = n3; }
  return { text: out(t), changed: out(t) !== text };
}
