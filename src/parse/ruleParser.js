import { isBulletLine, stripBullet, joinWrapped, tidyPunctuation } from '../ingest/normalize.js';
import { findDates, stripDates, formatDate } from './dates.js';
import { findUrls, parseContact } from './contact.js';
import { extractSkills, lookupSkill } from '../knowledge/skills.js';
import { sectionize } from './sections.js';
import { emptyResume, coerceResume } from '../schema.js';

export const TITLE_RE = /\b(intern|internship|trainee|engineer|developer|programmer|analyst|scientist|architect|designer|manager|consultant|lead|specialist|administrator|researcher|officer|associate|assistant|fellow|executive|director|head|founder|co-founder|member|volunteer|coordinator|technologist|freelance[r]?|tester|qa|sde|president|secretary|representative|mentor|ambassador|captain|chair|editor|writer)\b/i;
const COMPANY_RE = /\b(ltd|limited|inc|llc|llp|pvt|private|corp|corporation|technologies|technology|labs|solutions|systems|services|group|foundation|bank|institute|university|college|company|co\.|software|consultancy|studio|enterprises|ventures|network|club|society|chapter|association)\b/i;
const INSTITUTION_RE = /\b(university|college|institute|school|academy|polytechnic|vidyalaya|vidyapeeth|iit|nit|iiit|bits|institution|campus)\b/i;
const DEGREE_RE = /\b(b\.?\s?tech|b\.?\s?e\.?|b\.?\s?sc|b\.?\s?com|b\.?\s?a\.?|bca|bba|bachelor[s']*|m\.?\s?tech|m\.?\s?e\.?|m\.?\s?sc|mca|mba|mms|master[s']*|ph\.?\s?d|diploma|associate degree|postgraduate|undergraduate|pgdm)\b/i;
const SCHOOL_LEVEL_RE = /\b(hsc|ssc|isc|icse|cbse|class\s*(?:x|xii|10|12)|(?:10|12)th|higher secondary|secondary school|intermediate|high school|matriculation)\b/i;
const GRADE_RE = /\b(?:cgpa|gpa|cpi|spi|percentage|percentile|grade|score|marks)\s*[:\-]?\s*([0-9]+(?:\.[0-9]+)?)\s*(?:\/\s*([0-9]+(?:\.[0-9]+)?))?\s*%?/i;
const CITIES = /^(?:remote|hybrid|onsite|on-site|mumbai|navi mumbai|pune|delhi|new delhi|noida|gurgaon|gurugram|bangalore|bengaluru|hyderabad|chennai|kolkata|ahmedabad|jaipur|indore|kochi|thane|nagpur|surat|lucknow|chandigarh|coimbatore|vadodara|bhopal|mysore|mysuru|london|new york|san francisco|seattle|austin|boston|chicago|toronto|singapore|dubai|doha|berlin|amsterdam|sydney|remote\s*\(.*\))$/i;
const PLACE_WORDS = /\b(india|usa|uk|uae|qatar|canada|germany|australia|maharashtra|karnataka|tamil nadu|telangana|gujarat|kerala|delhi|haryana|uttar pradesh|rajasthan|west bengal|california|texas)\b/i;

export function isLocation(seg) {
  const s = seg.trim();
  if (!s) return false;
  if (CITIES.test(s)) return true;
  const parts = s.split(/\s*,\s*/);
  if (parts.length >= 2 && parts.every((p) => /^[A-Z][A-Za-z .'-]*$/.test(p)) && !TITLE_RE.test(s) && !COMPANY_RE.test(s)) return true;
  return PLACE_WORDS.test(s) && s.split(/\s+/).length <= 4 && !TITLE_RE.test(s);
}

const SEPS = /\t|\s+\|\s+|\s+[-\u2013\u2014]\s+|\s+@\s+|\s+at\s+(?=[A-Z])|\s*\u2022\s*|\s*\|\s*/;
export function splitSegments(text) {
  return text.split(SEPS).map((s) => s.replace(/^[\s,;:-]+|[\s,;:-]+$/g, '')).filter(Boolean);
}

export function parseHeaderBlock(headerLines) {
  const joined = headerLines.join('\t');
  const dates = findDates(joined);
  const range = dates.find((d) => !d.single) || dates[0] || null;
  let rest = stripDates(joined);
  const segs = splitSegments(rest);
  let title = '', company = '', location = '';
  const unknown = [];
  for (const s0 of segs) {
    let s = s0;
    if (!location && isLocation(s)) { location = s; continue; }
    if (!title && TITLE_RE.test(s) && !(COMPANY_RE.test(s) && !/\b(engineer|developer|intern)\b/i.test(s))) { title = s; continue; }
    // "Zoho Corp, Chennai": trailing ", City"
    const m = s.match(/^(.*?),\s*([^,]+)$/);
    if (m && !location && isLocation(m[2])) { location = m[2]; s = m[1]; }
    unknown.push(s);
  }
  company = unknown.find((s) => COMPANY_RE.test(s)) || unknown[0] || '';
  if (!title) title = unknown.find((s) => s !== company) || '';
  const startS = range ? formatDate(range.start) : '';
  const endS = range ? (range.end ? formatDate(range.end) : '') : '';
  return { company: tidyPunctuation(company), title: tidyPunctuation(title), location, start: startS, end: range && range.single ? '' : endS, single: range?.single ? startS : '' };
}

/** Group a section's lines into [{head:[...], bullets:[...]}] entries. */
export function segmentEntries(lines) {
  const entries = [];
  let cur = null, lastWasBullet = false, bulletX = null, headX = null, prevLine = null;
  const push = () => { if (cur && (cur.head.length || cur.bullets.length)) entries.push(cur); cur = null; };
  for (const l of lines) {
    const t = l.text.trim();
    if (!t) continue;
    if (isBulletLine(t)) {
      if (!cur) cur = { head: [], bullets: [] };
      cur.bullets.push(stripBullet(t));
      lastWasBullet = true; bulletX = l.x; prevLine = l;
      continue;
    }
    const hasDate = findDates(t).length > 0;
    const prev = cur && cur.bullets.length ? cur.bullets[cur.bullets.length - 1] : '';
    const sameBlock = prevLine && prevLine.page === l.page && (prevLine.y - l.y) <= Math.max(l.size || 10, 8) * 1.75;
    const sepLike = /\t|\s\|\s/.test(t) || (l.emph === true);
    const looksContinuation = lastWasBullet && cur && !hasDate && !sepLike && sameBlock &&
      (/^[a-z(,;]/.test(t) || (!/[.!?:]$/.test(prev) && !TITLE_RE.test(t) && !COMPANY_RE.test(t)));
    prevLine = l;
    if (looksContinuation) { cur.bullets[cur.bullets.length - 1] = joinWrapped([prev, t]); continue; }
    // header-like line
    if (cur && cur.bullets.length) { push(); }
    if (cur && cur.head.length && hasDate && cur.head.some((h) => findDates(h).length)) push();
    if (cur && cur.head.length >= 3) push();
    if (!cur) cur = { head: [], bullets: [] };
    if (headX == null) headX = l.x;
    cur.head.push(t);
    lastWasBullet = false;
  }
  push();
  return entries;
}

function parseWorkLike(lines, kind) {
  return segmentEntries(lines).map((e) => {
    const h = parseHeaderBlock(e.head);
    const text = e.head.join(' ') + ' ' + e.bullets.join(' ');
    const tech = extractSkills(text).map((s) => s.name);
    if (!e.head.length) return { company: '', title: '', location: '', start: '', end: '', bullets: e.bullets, tech, plain: true };
    return { company: h.company, title: h.title, location: h.location, start: h.start || h.single, end: h.end, bullets: e.bullets, tech, org: h.company, role: h.title };
  });
}

function parseProjects(lines) {
  return segmentEntries(lines).map((e) => {
    const headText = e.head.join(' ');
    const urls = findUrls(headText);
    const dates = findDates(headText);
    let name = stripDates(headText);
    for (const u of urls) name = name.replace(u, ' ');
    let tech = [];
    const par = name.match(/\(([^)]*)\)/);
    if (par && (extractSkills(par[1]).length || par[1].includes(','))) { tech = par[1].split(/\s*[,;/]\s*/).filter(Boolean); name = name.replace(par[0], ' '); }
    const segs = splitSegments(name);
    name = segs[0] || '';
    for (const s of segs.slice(1)) { if (extractSkills(s).length) tech.push(...s.split(/\s*[,;/]\s*/).filter(Boolean)); }
    const all = extractSkills(e.head.join(' ') + ' ' + e.bullets.join(' ')).map((s) => s.name);
    return { name: tidyPunctuation(name), tech: [...new Set(tech.length ? tech : all.slice(0, 8))], link: urls[0] || '', date: dates[0] ? (dates[0].raw) : '', bullets: e.bullets };
  });
}

function parseEducation(lines) {
  const entries = [];
  const marks = [];
  let cur = null;
  const flush = () => { if (cur && (cur.institution || cur.degree)) entries.push(cur); cur = null; };
  for (const l of lines) {
    const t = l.text.trim().replace(/^[\u2022*\-\u2013]\s*/, '');
    if (!t) continue;
    if (SCHOOL_LEVEL_RE.test(t) && /\d/.test(t) && !DEGREE_RE.test(t.replace(SCHOOL_LEVEL_RE, ''))) {
      for (const part of t.split(/\s*[,;|]\s*(?=(?:hsc|ssc|isc|icse|cbse|class|10th|12th))/i)) {
        const dm = findDates(part)[0];
        const cleaned = stripDates(part).replace(/\(\s*\)/g, '').replace(/\s*[-\u2013:]\s*/, ': ').trim();
        marks.push(dm ? `${cleaned} (${dm.raw})` : cleaned);
      }
      continue;
    }
    const g = t.match(GRADE_RE);
    const hasInst = INSTITUTION_RE.test(t), hasDeg = DEGREE_RE.test(t);
    if (g && !hasInst && !hasDeg) {
      if (cur) cur.grade = (/(cgpa|gpa|cpi|spi)/i.test(t) ? t.match(/cgpa|gpa|cpi|spi/i)[0].toUpperCase() + ': ' : '') + g[1] + (g[2] ? '/' + g[2] : (/%/.test(t) ? '%' : ''));
      continue;
    }
    if (hasInst || hasDeg) {
      if (cur && (cur.institution && hasInst || cur.degree && hasDeg)) flush();
      cur = cur || { institution: '', degree: '', location: '', start: '', end: '', grade: '', details: [] };
      const d = findDates(t);
      const range = d.find((x) => !x.single) || d[0];
      if (range) { cur.start = range.single ? '' : formatDate(range.start); cur.end = range.single ? formatDate(range.start) : formatDate(range.end); }
      let rest = stripDates(t);
      if (g) { rest = rest.replace(g[0], ''); cur.grade = (/(cgpa|gpa)/i.test(g[0]) ? g[0].match(/cgpa|gpa/i)[0].toUpperCase() + ': ' : '') + g[1] + (g[2] ? '/' + g[2] : ''); }
      for (const s of splitSegments(rest.replace(/,\s*(?=(?:[A-Z]))/g, '\t'))) {
        if (INSTITUTION_RE.test(s) && !cur.institution) cur.institution = s;
        else if (DEGREE_RE.test(s) && !cur.degree) cur.degree = s;
        else if (isLocation(s) && !cur.location) cur.location = s;
        else if (!cur.degree && !INSTITUTION_RE.test(s)) cur.degree = s;
        else if (!cur.institution) cur.institution = s;
      }
      continue;
    }
    if (cur && !cur.institution && /^[A-Z]/.test(t) && stripDates(t).split(/\s+/).length <= 8) {
      const d0 = findDates(t).find((x) => !x.single) || findDates(t)[0];
      cur.institution = stripDates(t).replace(/[,\s]+$/, '');
      if (d0 && !cur.end) { cur.start = d0.single ? '' : formatDate(d0.start); cur.end = d0.single ? formatDate(d0.start) : formatDate(d0.end); }
      continue;
    }
    if (cur) { const d = findDates(t)[0]; if (d && !cur.end) { cur.start = d.single ? '' : formatDate(d.start); cur.end = d.single ? formatDate(d.start) : formatDate(d.end); } else cur.details.push(t); }
  }
  flush();
  return { entries, marks };
}

export function parseSkillLines(lines) {
  const groups = [];
  let last = null;
  for (const l of lines) {
    const t = stripBullet(l.text.trim());
    if (!t) continue;
    const m = t.match(/^([A-Za-z][A-Za-z &/+.-]{1,34}?)\s*[:\u2013-]\s+(.+)$/);
    let label = '', body = t;
    if (m && !lookupSkill(m[1])) { label = m[1].trim(); body = m[2]; }
    const items = body.split(/\s*[,;|\u2022\t]\s*|\s{3,}/).map((x) => x.replace(/^and\s+/i, '').trim()).filter((x) => x && x.length < 48);
    if (!label && last && !/[,;]$/.test(last.raw) === false) { last.items.push(...items); last.raw = t; continue; }
    const g = { category: label, items, raw: t };
    groups.push(g); last = g;
  }
  return groups.map(({ category, items }) => ({ category, items: [...new Set(items)] }));
}

function listItems(lines) {
  const out = [];
  for (const l of lines) {
    const t = l.text.trim();
    if (!t) continue;
    if (isBulletLine(t) || !out.length) out.push(stripBullet(t));
    else if (/^[a-z(,;]/.test(t) || !/[.!?]$/.test(out[out.length - 1]) && t.split(/\s+/).length < 6 && /^[a-z]/.test(t)) out[out.length - 1] = joinWrapped([out[out.length - 1], t]);
    else out.push(t);
  }
  return out.filter(Boolean);
}

const CERT_RE = /\b(certif\w*|licen[sc]e\w*|coursera|udemy|nptel|edx|specializ\w+|nanodegree|credential)\b/i;
const HOBBY_RE = /^(hobbies|interests?)\s*[:\-]/i;

/** Deterministic parse of a full resume. Returns {resume, confidence, sections, notes}. */
export function ruleParse(extracted) {
  const { header, sections } = sectionize(extracted.lines, extracted.bodySize);
  const r = emptyResume();
  const contact = parseContact(header.length ? header : extracted.lines.slice(0, 6), extracted.links);
  r.basics = { ...r.basics, ...contact };
  const conf = { contact: 0, sections: {} };
  conf.contact = (contact.name ? 0.4 : 0) + (contact.email ? 0.3 : 0) + (contact.phone ? 0.2 : 0) + (contact.location || contact.links.length ? 0.1 : 0);
  const notes = [];

  for (const s of sections) {
    const keys = [s.key, ...(s.also || [])];
    switch (s.key) {
      case 'summary': r.summary = joinWrapped(s.lines.map((l) => l.text)); conf.sections.summary = 1; break;
      case 'experience': {
        const items = parseWorkLike(s.lines, 'work');
        r.experience.push(...items);
        conf.sections.experience = items.length ? items.filter((e) => e.company && e.title && e.start).length / items.length : 0;
        break;
      }
      case 'projects': {
        const items = parseProjects(s.lines);
        r.projects.push(...items);
        conf.sections.projects = items.length ? items.filter((p) => p.name && p.bullets.length).length / items.length : 0;
        break;
      }
      case 'education': {
        const { entries, marks } = parseEducation(s.lines);
        r.education.push(...entries); r.schoolMarks.push(...marks);
        conf.sections.education = entries.length ? entries.filter((e) => e.institution && e.degree).length / entries.length : (marks.length ? 0.5 : 0);
        break;
      }
      case 'skills': {
        r.skills.push(...parseSkillLines(s.lines));
        conf.sections.skills = r.skills.length ? 1 : 0;
        break;
      }
      case 'leadership': {
        const items = parseWorkLike(s.lines, 'lead');
        r.leadership.push(...items.map((e) => ({ org: e.org || e.company, role: e.role || e.title, start: e.start, end: e.end, bullets: e.bullets })));
        conf.sections.leadership = items.length ? 0.8 : 0;
        break;
      }
      case 'languages': r.languages.push(...listItems(s.lines).flatMap((x) => x.split(/\s*[,;]\s*/))); break;
      case 'interests': r.interests.push(...listItems(s.lines).flatMap((x) => x.split(/\s*[,;]\s*/))); break;
      case 'references': break;
      default: {
        const items = listItems(s.lines);
        for (const it of items) {
          if (HOBBY_RE.test(it)) r.interests.push(...it.replace(HOBBY_RE, '').split(/\s*[,;]\s*/).filter(Boolean));
          else if (CERT_RE.test(it) || s.key === 'certifications' || keys.includes('certifications') && CERT_RE.test(it)) r.certifications.push(it);
          else r.achievements.push(it);
        }
        conf.sections[s.key] = items.length ? 1 : 0;
      }
    }
  }
  // Skills never listed explicitly: infer from experience/projects text (grounded in source)
  if (!r.skills.length) {
    const found = extractSkills([...r.experience, ...r.projects].flatMap((e) => e.bullets).join(' '));
    if (found.length) { r.skills.push({ category: '', items: found.map((f) => f.name) }); notes.push('Skills section missing: inferred from experience and project text.'); }
  }
  const major = ['experience', 'projects', 'education', 'skills'];
  const present = major.filter((k) => conf.sections[k] != null);
  const sectionScore = present.length ? present.reduce((a, k) => a + conf.sections[k], 0) / present.length : 0;
  const unstructured = sections.length < 2 || present.length < 2;
  const confidence = unstructured ? Math.min(0.3, sectionScore) : 0.25 * conf.contact + 0.75 * sectionScore;
  r.meta.sources.push('pdf');
  return { resume: coerceResume(r), confidence, conf, unstructured, notes, sections: sections.map((s) => ({ key: s.key, title: s.title, lines: s.lines.map((l) => l.text) })), header: header.map((l) => l.text) };
}
