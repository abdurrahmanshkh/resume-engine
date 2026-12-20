import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function stableStringify(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`;
  return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(v[k])}`).join(',')}}`;
}
export const hash = (v) => crypto.createHash('sha256').update(typeof v === 'string' ? v : stableStringify(v)).digest('hex');

/** Content-addressed response cache. Re-running the same resume (or retrying after a crash) costs zero API calls. */
export class DiskCache {
  constructor(dir = '.resume-engine/cache') { this.dir = dir; this.mem = new Map(); }
  get(key) {
    if (this.mem.has(key)) return this.mem.get(key);
    if (!this.dir) return undefined;
    try { const v = JSON.parse(fs.readFileSync(path.join(this.dir, `${key}.json`), 'utf8')); this.mem.set(key, v); return v; } catch { return undefined; }
  }
  set(key, value) {
    this.mem.set(key, value);
    if (!this.dir) return;
    try { fs.mkdirSync(this.dir, { recursive: true }); fs.writeFileSync(path.join(this.dir, `${key}.json`), JSON.stringify(value)); } catch { /* cache is best-effort */ }
  }
}
