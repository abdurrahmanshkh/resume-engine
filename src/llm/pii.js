import { EMAIL_RE, findPhones, findUrls } from '../parse/contact.js';

/**
 * Free-tier prompts may be used to improve Google products, so personal identifiers are replaced by placeholders before any
 * text leaves the machine and restored afterwards. The model never needs your phone number or email to rewrite a bullet.
 */
export class PiiVault {
  constructor({ enabled = true } = {}) { this.enabled = enabled; this.map = new Map(); this.n = 0; this.known = []; }
  /** Always replace this exact value (e.g. the candidate's own name) with a placeholder. */
  addKnown(kind, value) { if (this.enabled && value && value.length > 2) this.known.push([kind, value]); }
  _token(kind, value) {
    for (const [t, v] of this.map) if (v === value) return t;
    const t = `[[${kind}_${++this.n}]]`;
    this.map.set(t, value);
    return t;
  }
  register(kind, value) { if (this.enabled && value) return this._token(kind, value); return value; }
  redact(text) {
    if (!this.enabled || !text) return text;
    let s = String(text);
    for (const [kind, v] of this.known) s = s.replace(new RegExp(v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), this._token(kind, v));
    for (const e of s.match(EMAIL_RE) || []) s = s.split(e).join(this._token('EMAIL', e));
    for (const p of findPhones(s)) s = s.split(p).join(this._token('PHONE', p));
    for (const u of findUrls(s).filter((x) => /linkedin|github|gitlab|\/in\//i.test(x))) s = s.split(u).join(this._token('URL', u));
    return s;
  }
  restore(value) {
    if (!this.enabled) return value;
    if (typeof value === 'string') { let s = value; for (const [t, v] of this.map) s = s.split(t).join(v); return s; }
    if (Array.isArray(value)) return value.map((x) => this.restore(x));
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, this.restore(v)]));
    return value;
  }
}
