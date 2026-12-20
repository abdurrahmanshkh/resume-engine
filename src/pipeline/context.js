import { ruleParse } from '../parse/ruleParser.js';
import { findEmails, findPhones, findUrls, labelUrl } from '../parse/contact.js';
import { extractSkills } from '../knowledge/skills.js';
import { coerceResume, emptyResume } from '../schema.js';

export function linesFromText(text) {
  return String(text).split(/\r?\n/).map((t, i) => ({ text: t.replace(/\s+$/g, ''), x: 0, y: -i * 12, page: 1, col: 'S', size: 10, emph: undefined })).filter((l) => l.text.trim());
}
export const asExtracted = (text) => ({ lines: linesFromText(text), links: [], bodySize: 10, columns: 1, numPages: 1, scanned: false, text: String(text), chars: String(text).length });

/**
 * Offline interpretation of the user's free-form context (used when the AI is unavailable): parse headings/bullets if the user wrote
 * a structured note, harvest contact details and skills, and report the free prose that could not be used without AI.
 */
export function heuristicContext(text) {
  const parsed = ruleParse(asExtracted(text));
  const r = coerceResume(parsed.resume);
  const emails = findEmails(text), phones = findPhones(text), urls = findUrls(text);
  const nameMatch = text.match(/(?:my name is|i am|i'm)\s+([A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+){1,3})/);
  r.basics = { ...emptyResume().basics, name: nameMatch ? nameMatch[1] : '', email: emails[0] || '', phone: phones[0] || '', links: urls.map((u) => ({ label: labelUrl(u), url: u })) };
  const skills = extractSkills(text).map((s) => s.name);
  if (!r.skills.length && skills.length) r.skills = [{ category: '', items: skills }];
  const structured = parsed.sections.length >= 2;
  const unused = structured ? [] : text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter((s) => s.length > 25);
  r.meta.unusedContext = unused;
  return { resume: r, unused };
}
