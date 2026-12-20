import { numberTokens } from '../quality/grounding.js';
import { relevance } from '../quality/jdMatch.js';
import { parseDate, monthIndex } from '../parse/dates.js';
import { isCurrent } from '../schema.js';

export function scoreBullet(text, keywords = []) {
  const hasMetric = numberTokens(text).some((n) => n.value > 10 || n.pct);
  let s = 5 + (hasMetric ? 2 : 0) + Math.min(3, relevance(text, keywords) * 0.5);
  if (text.length < 45) s -= 1;
  return +s.toFixed(2);
}
export function buildScores(r, keywords = []) {
  const sc = { bullets: {}, entries: {} };
  const nowIdx = new Date().getFullYear() * 12 + new Date().getMonth();
  for (const list of [r.experience, r.projects, r.leadership]) for (const e of list) sc.bullets[e.id] = e.bullets.map((b) => scoreBullet(b, keywords));
  for (const e of r.experience) {
    const end = isCurrent(e.end) ? nowIdx : monthIndex(parseDate(e.end) || parseDate(e.start)) ?? nowIdx - 36;
    sc.entries[e.id] = +(8 - Math.min(7, (nowIdx - end) / 12) + Math.min(3, relevance(`${e.title} ${e.bullets.join(' ')}`, keywords) * 0.3)).toFixed(2);
  }
  for (const p of r.projects) sc.entries[p.id] = +(5 + Math.min(3, relevance(`${p.name} ${p.tech.join(' ')} ${p.bullets.join(' ')}`, keywords) * 0.3) + (p.link ? 0.6 : 0) + (p.bullets.some((b) => numberTokens(b).some((n) => n.value > 10)) ? 0.6 : 0)).toFixed(2);
  for (const l of r.leadership) sc.entries[l.id] = 4.5;
  return sc;
}
