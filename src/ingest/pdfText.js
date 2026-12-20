import fs from 'node:fs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { normalizeText } from './normalize.js';

const median = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

/**
 * Layout-aware PDF text extraction.
 * Returns lines in reading order (handles two-column / sidebar layouts), font-size and emphasis hints,
 * hyperlink annotations (anchor text + URL), and flags for scanned (image-only) PDFs.
 */
export async function extractPdf(input) {
  const buf = typeof input === 'string' ? fs.readFileSync(input) : input;
  const data = new Uint8Array(buf.buffer ? buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) : buf);
  const pdf = await getDocument({ data, verbosity: 0, isEvalSupported: false, disableFontFace: true, useSystemFonts: false }).promise;
  const pages = [];
  const links = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const items = tc.items
      .filter((i) => typeof i.str === 'string' && i.str.trim() !== '')
      .map((i) => ({ str: i.str, x: i.transform[4], y: i.transform[5], w: i.width, size: Math.hypot(i.transform[0], i.transform[1]) || i.height || 10, font: i.fontName }));
    const anns = await page.getAnnotations().catch(() => []);
    for (const a of anns) {
      if (a.subtype !== 'Link' || !a.url) continue;
      const [x1, y1, x2, y2] = a.rect;
      const hit = items.filter((i) => i.x < x2 && i.x + i.w > x1 && i.y > y1 - 2 && i.y < y2 + 2).sort((a1, b1) => a1.x - b1.x);
      links.push({ url: a.url, text: hit.map((h) => h.str).join(' ').trim(), page: p });
    }
    pages.push({ n: p, width: viewport.width, height: viewport.height, items });
  }
  const allItems = pages.flatMap((p) => p.items);
  const totalChars = allItems.reduce((n, i) => n + i.str.replace(/\s/g, '').length, 0);
  const sizes = allItems.flatMap((i) => Array(Math.max(1, i.str.length)).fill(Math.round(i.size * 2) / 2));
  const bodySize = median(sizes) || 10;
  const fontCount = new Map();
  for (const i of allItems) fontCount.set(i.font, (fontCount.get(i.font) || 0) + i.str.length);
  const bodyFont = [...fontCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];

  let lines = [];
  let columns = 1;
  for (const pg of pages) {
    const { lines: pl, columns: c } = pageToLines(pg, bodySize, bodyFont);
    columns = Math.max(columns, c);
    lines.push(...pl);
  }
  lines = removeRunningHeaders(lines, pages.length);
  const text = lines.map((l) => l.text).join('\n');
  return {
    lines, text, links, bodySize, columns, numPages: pdf.numPages,
    scanned: totalChars < 150 * Math.max(1, pdf.numPages) * 0.4 || totalChars < 120,
    chars: totalChars,
  };
}

function detectGutter(items, width) {
  if (items.length < 14) return null;
  const bins = new Int32Array(Math.ceil(width) + 2);
  for (const i of items) for (let x = Math.max(0, Math.floor(i.x)); x <= Math.min(bins.length - 1, Math.ceil(i.x + i.w)); x++) bins[x]++;
  const lo = Math.floor(width * 0.16), hi = Math.ceil(width * 0.84);
  const thr = Math.max(1, Math.floor(items.length * 0.04));
  let best = null, run = null;
  for (let x = lo; x <= hi; x++) {
    if (bins[x] <= thr) { run = run || { a: x, b: x }; run.b = x; if (!best || run.b - run.a > best.b - best.a) best = { ...run }; } else run = null;
  }
  if (!best || best.b - best.a < 10) return null;
  const left = items.filter((i) => i.x + i.w <= best.a + 3);
  const right = items.filter((i) => i.x >= best.b - 3);
  if (left.length < 6 || right.length < 6) return null;
  const aligned = (arr) => { const m = new Map(); for (const i of arr) { const k = Math.round(i.x / 3); m.set(k, (m.get(k) || 0) + 1); } return Math.max(...m.values()); };
  if (aligned(right) < 4 || aligned(left) < 3) return null; // right-aligned dates are not a column
  return best;
}

function groupLines(items, tol) {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows = [];
  for (const it of sorted) {
    const row = rows.find((r) => Math.abs(r.y - it.y) <= tol);
    if (row) row.items.push(it); else rows.push({ y: it.y, items: [it] });
  }
  return rows;
}

function rowToLine(row, page, col, bodySize, bodyFont) {
  const its = row.items.sort((a, b) => a.x - b.x);
  let text = '';
  let prevEnd = null;
  for (const it of its) {
    if (prevEnd != null) {
      const gap = it.x - prevEnd;
      const sz = it.size || bodySize;
      if (gap > sz * 2.6) text += '\t';
      else if (gap > sz * 0.14 && !text.endsWith(' ') && !it.str.startsWith(' ')) text += ' ';
    }
    text += it.str;
    prevEnd = it.x + it.w;
  }
  const chars = its.reduce((n, i) => n + i.str.length, 0);
  const nonBody = its.filter((i) => i.font !== bodyFont).reduce((n, i) => n + i.str.length, 0);
  return {
    text: normalizeText(text).replace(/\s*\t\s*/g, '\t'),
    x: its[0].x, x2: its[its.length - 1].x + its[its.length - 1].w, y: row.y, page, col,
    size: Math.max(...its.map((i) => i.size)), emph: nonBody / Math.max(1, chars) > 0.6,
  };
}

function pageToLines(pg, bodySize, bodyFont) {
  const tol = Math.max(1.5, bodySize * 0.4);
  const gut = detectGutter(pg.items, pg.width);
  if (!gut) {
    return { lines: groupLines(pg.items, tol).map((r) => rowToLine(r, pg.n, 'S', bodySize, bodyFont)).filter((l) => l.text), columns: 1 };
  }
  const L = [], R = [], S = [];
  for (const it of pg.items) {
    if (it.x < gut.a && it.x + it.w > gut.b) S.push(it);
    else if (it.x + it.w / 2 < (gut.a + gut.b) / 2) L.push(it); else R.push(it);
  }
  const mk = (arr, col) => groupLines(arr, tol).map((r) => rowToLine(r, pg.n, col, bodySize, bodyFont)).filter((l) => l.text);
  const spanning = mk(S, 'S').sort((a, b) => b.y - a.y);
  const left = mk(L, 'L'), right = mk(R, 'R');
  const out = [];
  let upper = Infinity;
  const bands = [...spanning.map((s) => s.y), -Infinity];
  for (let b = 0; b < bands.length; b++) {
    const lower = bands[b];
    const inBand = (l) => l.y <= upper && l.y > lower;
    out.push(...left.filter(inBand).sort((a, c) => c.y - a.y), ...right.filter(inBand).sort((a, c) => c.y - a.y));
    if (b < spanning.length) out.push(spanning[b]);
    upper = lower;
  }
  // spanning line itself belongs to band boundary: ensure lines equal to boundary y are not lost
  const emitted = new Set(out);
  for (const l of [...left, ...right]) if (!emitted.has(l)) out.push(l);
  return { lines: out, columns: 2 };
}

function removeRunningHeaders(lines, nPages) {
  const pageNo = /^(?:page\s*)?\d{1,2}(?:\s*(?:of|\/)\s*\d{1,2})?$/i;
  let out = lines.filter((l) => !pageNo.test(l.text.trim()));
  if (nPages > 1) {
    const count = new Map();
    for (const l of out) count.set(l.text, (count.get(l.text) || new Set()).add(l.page));
    out = out.filter((l) => !(count.get(l.text).size >= nPages && l.text.length < 60 && !/^[A-Z][A-Z\s&]+$/.test(l.text)));
  }
  return out;
}
