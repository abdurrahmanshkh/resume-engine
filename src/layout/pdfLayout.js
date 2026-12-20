import PDFDocument from 'pdfkit';
import { sanitize, displayUrl, hrefOf } from './text.js';
import { isCurrent } from '../schema.js';

export const PAGE_SIZES = { A4: [595.28, 841.89], LETTER: [612, 792] };
export const HEAD = { skills: 'TECHNICAL SKILLS', summary: 'SUMMARY', experience: 'WORK EXPERIENCE', projects: 'PROJECTS', education: 'EDUCATION', leadership: 'LEADERSHIP AND COMMUNITY', achievements: 'ACHIEVEMENTS AND CERTIFICATIONS', additional: 'ADDITIONAL INFORMATION' };
const FONT_STD = { regular: 'Helvetica', bold: 'Helvetica-Bold', italic: 'Helvetica-Oblique', boldItalic: 'Helvetica-BoldOblique' };

export const DEFAULT_THEME = {
  page: 'A4', marginX: 34, marginTop: 30, marginBottom: 28, nameSize: 22, accent: '#1F2937', fontFiles: null, avoidEmDash: true,
  periodAfterBullets: true,
};

/** Font metrics + text measurement backed by PDFKit itself, so measured layout == rendered layout. */
export class Typesetter {
  constructor(theme) {
    this.theme = { ...DEFAULT_THEME, ...theme };
    this.doc = new PDFDocument({ size: this.theme.page, margin: 0 });
    this.fonts = { ...FONT_STD };
    if (this.theme.fontFiles) {
      for (const k of Object.keys(FONT_STD)) { const f = this.theme.fontFiles[k]; if (f) { this.doc.registerFont(`custom-${k}`, f); this.fonts[k] = `custom-${k}`; } }
    }
    this.cache = new Map();
    this.unicode = !!this.theme.fontFiles;
  }
  clean(t) { return sanitize(t, { avoidEmDash: this.theme.avoidEmDash, unicode: this.unicode }); }
  cleanKeep(t) { return sanitize(t, { avoidEmDash: this.theme.avoidEmDash, unicode: this.unicode, keepEdges: true }); }
  width(text, font, size) {
    const k = `${font}|${size}|${text}`;
    let w = this.cache.get(k);
    if (w === undefined) { w = this.doc.font(this.fonts[font]).fontSize(size).widthOfString(text); this.cache.set(k, w); }
    return w;
  }
  get pageW() { return PAGE_SIZES[this.theme.page]?.[0] ?? PAGE_SIZES.A4[0]; }
  get pageH() { return PAGE_SIZES[this.theme.page]?.[1] ?? PAGE_SIZES.A4[1]; }
}

/** Greedy word wrap over styled runs. widths[0] = first line width, widths[1] = following lines. */
export function wrapRich(ts, runs, size, widths) {
  const words = [];
  for (const r of runs) {
    const parts = ts.cleanKeep(r.text).split(/(\s+)/).filter((x) => x !== '');
    for (const p of parts) words.push({ text: p, font: r.font || 'regular', link: r.link });
  }
  const lines = [[]];
  let w = 0, limit = widths[0];
  const flush = () => { lines.push([]); w = 0; limit = widths[1] ?? widths[0]; };
  for (const tok of words) {
    const isSpace = /^\s+$/.test(tok.text);
    const tw = ts.width(isSpace ? ' ' : tok.text, tok.font, size);
    if (isSpace) { if (lines[lines.length - 1].length) { lines[lines.length - 1].push({ ...tok, text: ' ', w: tw }); w += tw; } continue; }
    if (w + tw > limit + 0.01 && lines[lines.length - 1].some((x) => x.text.trim())) {
      const cur = lines[lines.length - 1];
      while (cur.length && cur[cur.length - 1].text === ' ') cur.pop();
      flush();
    }
    lines[lines.length - 1].push({ ...tok, w: tw });
    w += tw;
  }
  for (const l of lines) while (l.length && l[l.length - 1].text === ' ') l.pop();
  return lines.filter((l) => l.length);
}
const lineWidth = (l) => l.reduce((n, t) => n + t.w, 0);
export function mergeRuns(line) {
  const out = [];
  for (const t of line) {
    const last = out[out.length - 1];
    if (last && last.font === t.font && last.link === t.link) { last.text += t.text; last.w += t.w; } else out.push({ ...t });
  }
  return out;
}

/* ---------------------------- resume -> blocks ---------------------------- */
const rng = (s, e, single) => {
  if (s && e) return s === e ? s : `${s} - ${e}`;
  return single ? (e || s || '') : (s || e || '');
};

export function buildBlocks(r, { sectionOrder, periodAfterBullets = true, options = {} } = {}) {
  const B = [];
  const bullet = (text, id, extra = {}) => B.push({ t: 'bullet', runs: Array.isArray(text) ? text : [{ text }], id, ...extra });
  const section = (title, key) => B.push({ t: 'section', title, key });
  const row = (left, right, extra = {}) => B.push({ t: 'row', left, right, ...extra });

  B.push({ t: 'name', text: r.basics.name || 'Your Name' });
  const c1 = [];
  if (r.basics.location) c1.push({ text: r.basics.location });
  if (r.basics.phone) c1.push({ text: r.basics.phone });
  if (r.basics.email) c1.push({ text: r.basics.email, link: `mailto:${r.basics.email}` });
  const c2 = r.basics.links.map((l) => ({ text: displayUrl(l.url), link: hrefOf(l.url) }));
  if (c1.length) B.push({ t: 'contact', segs: c1 });
  if (c2.length) B.push({ t: 'contact', segs: c2 });

  const order = sectionOrder || ['summary', 'skills', 'experience', 'projects', 'education', 'leadership', 'achievements'];
  for (const key of order) {
    if (key === 'summary' && r.summary) { section(HEAD.summary, key); B.push({ t: 'para', runs: [{ text: r.summary }], id: 'summary' }); }
    if (key === 'skills' && r.skills.length) {
      section(HEAD.skills, key);
      for (const g of r.skills) B.push({ t: 'kv', runs: [...(g.category ? [{ text: `${g.category}: `, font: 'bold' }] : []), { text: g.items.join(', ') }], id: `skills:${g.category}` });
    }
    if (key === 'experience' && r.experience.length) {
      section(HEAD.experience, key);
      r.experience.forEach((e, i) => {
        const left = [{ text: e.company || e.title, font: 'bold' }, ...(e.company && e.title ? [{ text: ` | ${e.title}`, font: 'italic' }] : [])];
        const dates = rng(e.start, isCurrent(e.end) ? 'Present' : e.end);
        row(left, [e.location, dates].filter(Boolean).join('  |  '), { id: e.id, first: i === 0, fallbackRight: dates });
        const cur = isCurrent(e.end);
        e.bullets.forEach((b, j) => bullet(b, `${e.id}:${j}`, { entry: e.id, current: cur }));
      });
    }
    if (key === 'projects' && r.projects.length) {
      section(HEAD.projects, key);
      r.projects.forEach((p, i) => {
        const left = [{ text: p.name, font: 'bold' }, ...(p.tech.length ? [{ text: ` | ${p.tech.join(', ')}`, font: 'italic' }] : [])];
        row(left, p.link ? displayUrl(p.link) : p.date, { id: p.id, first: i === 0, fallbackRight: p.link ? displayUrl(p.link) : p.date, linkRight: p.link ? hrefOf(p.link) : '' });
        p.bullets.forEach((b, j) => bullet(b, `${p.id}:${j}`, { entry: p.id }));
      });
    }
    if (key === 'education' && (r.education.length || r.schoolMarks.length)) {
      section(HEAD.education, key);
      r.education.forEach((e, i) => {
        const left = [{ text: e.institution || e.degree, font: 'bold' }, ...(e.institution && e.degree ? [{ text: ` | ${e.degree}${e.grade ? `, ${e.grade}` : ''}`, font: 'italic' }] : (e.grade ? [{ text: ` | ${e.grade}`, font: 'italic' }] : []))];
        row(left, rng(e.start, e.end, true), { id: e.id, first: i === 0 });
        for (const d of e.details) bullet(d, `${e.id}:d`, { entry: e.id });
      });
      if (r.schoolMarks.length) B.push({ t: 'kv', runs: [{ text: r.schoolMarks.join(', ') }], id: 'schoolMarks' });
    }
    if (key === 'leadership' && r.leadership.length) {
      section(HEAD.leadership, key);
      r.leadership.forEach((l, i) => {
        const head = [l.role, l.org].filter(Boolean).join(', ');
        const text = l.bullets.join(' ');
        const dates = rng(l.start, l.end);
        if (head) bullet([{ text: `${head}${dates ? ` (${dates})` : ''}${text ? ': ' : ''}`, font: 'bold' }, { text }], `${l.id}:0`, { entry: l.id });
        else for (const b of l.bullets) bullet(b, `${l.id}:0`, { entry: l.id });
      });
    }
    if (key === 'achievements' && (r.achievements.length || r.certifications.length)) {
      section(HEAD.achievements, key);
      r.achievements.forEach((a, i) => bullet(a.replace(/\.$/, '') + (periodAfterBullets ? '.' : ''), `ach:${i}`, { entry: 'ach' }));
      if (r.certifications.length) bullet([{ text: 'Certifications: ', font: 'bold' }, { text: r.certifications.join('; ') }], 'certs', { entry: 'certs' });
    }
    if (key === 'additional' && (r.languages.length || r.interests.length)) {
      section(HEAD.additional, key);
      if (r.languages.length) B.push({ t: 'kv', runs: [{ text: 'Languages: ', font: 'bold' }, { text: r.languages.join(', ') }], id: 'languages' });
      if (r.interests.length) B.push({ t: 'kv', runs: [{ text: 'Interests: ', font: 'bold' }, { text: r.interests.join(', ') }], id: 'interests' });
    }
  }
  return B;
}

/* ------------------------------ layout engine ------------------------------ */
export function layoutBlocks(ts, blocks, g) {
  const th = ts.theme;
  const W = ts.pageW - th.marginX * 2;
  const fs = g.fs, lead = fs * g.ratio;
  const cmds = [], widows = [];
  let y = th.marginTop;
  let sectionIdx = 0;
  const lineCmd = (lineTokens, x, yy, size) => cmds.push({ k: 'runs', x, y: yy, size, runs: mergeRuns(lineTokens) });
  for (let bi = 0; bi < blocks.length; bi++) {
    const b = blocks[bi];
    if (b.t === 'name') {
      const text = ts.clean(b.text), w = ts.width(text, 'bold', th.nameSize);
      cmds.push({ k: 'runs', x: (ts.pageW - w) / 2, y, size: th.nameSize, runs: [{ text, font: 'bold', w }], color: th.accent });
      y += th.nameSize * 1.18 + 1;
    } else if (b.t === 'contact') {
      const sep = ' | ';
      const lines = [[]];
      let cw = 0;
      b.segs.forEach((s, i) => {
        const txt = ts.clean(s.text), w = ts.width(txt, 'regular', fs), sw = ts.width(sep, 'regular', fs);
        const need = (lines[lines.length - 1].length ? sw : 0) + w;
        if (cw + need > W && lines[lines.length - 1].length) { lines.push([]); cw = 0; }
        if (lines[lines.length - 1].length) { lines[lines.length - 1].push({ text: sep, font: 'regular', w: sw }); cw += sw; }
        lines[lines.length - 1].push({ text: txt, font: 'regular', w, link: s.link }); cw += w;
      });
      for (const l of lines) { const w = lineWidth(l); lineCmd(l, (ts.pageW - w) / 2, y, fs); y += lead + 0.4; }
    } else if (b.t === 'section') {
      y += sectionIdx === 0 ? g.sectionGap * 0.6 : g.sectionGap;
      sectionIdx++;
      const size = fs + 1.2;
      cmds.push({ k: 'runs', x: th.marginX, y, size, runs: [{ text: b.title, font: 'bold', w: ts.width(b.title, 'bold', size) }], color: th.accent });
      y += size * 1.2 + 0.8;
      cmds.push({ k: 'rule', x1: th.marginX, x2: th.marginX + W, y, color: th.accent });
      y += 3;
    } else if (b.t === 'para' || b.t === 'kv') {
      const lines = wrapRich(ts, b.runs, fs, [W]);
      lines.forEach((l, i) => { lineCmd(l, th.marginX, y + i * lead, fs); });
      noteWidow(b, lines, W);
      y += lines.length * lead + (b.t === 'kv' ? 0.8 : 0);
    } else if (b.t === 'row') {
      if (!b.first) y += g.entryGap;
      let right = ts.clean(b.right || '');
      const leftW = () => b.left.reduce((n, x) => n + ts.width(ts.clean(x.text), x.font, fs), 0);
      let rw = right ? ts.width(right, 'regular', fs) : 0;
      if (right && leftW() + rw + 14 > W && b.fallbackRight !== undefined) { right = ts.clean(b.fallbackRight); rw = right ? ts.width(right, 'regular', fs) : 0; }
      const lines = wrapRich(ts, b.left, fs, [W - (rw ? rw + 14 : 0), W]);
      lines.forEach((l, i) => lineCmd(l, th.marginX, y + i * lead, fs));
      if (right) cmds.push({ k: 'runs', x: th.marginX + W - rw, y, size: fs, runs: [{ text: right, font: 'regular', w: rw, link: b.linkRight || undefined }] });
      y += lines.length * lead;
    } else if (b.t === 'bullet') {
      const ind = 10;
      const runs = b.runs.map((r) => ({ ...r, text: r.text }));
      const lines = wrapRich(ts, runs, fs, [W - ind]);
      cmds.push({ k: 'bullet', x: th.marginX + 1, y, size: fs });
      lines.forEach((l, i) => lineCmd(l, th.marginX + ind, y + i * lead, fs));
      noteWidow(b, lines, W - ind);
      y += lines.length * lead + g.bulletGap;
    }
  }
  function noteWidow(b, lines, w) {
    if (lines.length > 1) { const fill = lineWidth(lines[lines.length - 1]) / w; if (fill < 0.2 && b.id) widows.push({ id: b.id, fill, lines: lines.length }); }
  }
  return { cmds, height: y - th.marginTop, bottom: y, widows, g };
}

/* --------------------------------- render ---------------------------------- */
export function renderPdf(ts, layout, meta = {}) {
  const th = ts.theme;
  const doc = new PDFDocument({ size: th.page, margin: 0, info: { Title: meta.title || 'Resume', Author: meta.author || '', Subject: meta.subject || '', Keywords: meta.keywords || '', Creator: 'resume-engine', Producer: 'resume-engine (PDFKit)' }, displayTitle: true, lang: 'en-US', pdfVersion: '1.7', tagged: true });
  for (const k of Object.keys(ts.fonts)) if (ts.fonts[k].startsWith('custom-')) doc.registerFont(ts.fonts[k], th.fontFiles[k]);
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  const done = new Promise((res, rej) => { doc.on('end', () => res(Buffer.concat(chunks))); doc.on('error', rej); });
  for (const c of layout.cmds) {
    if (c.k === 'rule') { doc.save().lineWidth(0.8).strokeColor(c.color).moveTo(c.x1, c.y).lineTo(c.x2, c.y).stroke().restore(); continue; }
    if (c.k === 'bullet') { doc.font(ts.fonts.regular).fontSize(c.size).fillColor('#000000').text('\u2022', c.x, c.y, { lineBreak: false }); continue; }
    let x = c.x;
    for (const r of c.runs) {
      doc.font(ts.fonts[r.font || 'regular']).fontSize(c.size).fillColor(c.color || '#000000');
      const opts = { lineBreak: false, underline: false, ...(r.link ? { link: r.link } : {}) };
      doc.text(r.text, x, c.y, opts);
      x += r.w;
    }
  }
  doc.end();
  return done;
}
