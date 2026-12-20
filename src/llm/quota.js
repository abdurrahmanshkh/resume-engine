import fs from 'node:fs';
import path from 'node:path';

/** Quota day boundary: Gemini API daily quotas (RPD) reset at midnight Pacific time. */
export function pacificDay(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/**
 * Persistent per-model daily request ledger. Guarantees the engine never burns more calls than the free tier allows
 * (and survives process restarts). Counts every attempt that reached the API, refunds ones the API rejected with 429.
 */
export class QuotaLedger {
  constructor({ registry, file = '.resume-engine/quota.json', now = () => new Date(), reserveFraction = 0 } = {}) {
    this.registry = registry;
    this.file = file;
    this.now = now;
    this.reserveFraction = reserveFraction; // keep a safety margin (e.g. 0.05) of each model's daily quota unused
    this.state = null;
    this._load();
  }
  _fresh(day) { return { day, models: Object.fromEntries(Object.keys(this.registry).map((m) => [m, { used: 0 }])) }; }
  _load() {
    const day = pacificDay(this.now());
    if (!this.file) { if (!this.state || this.state.day !== day) this.state = this._fresh(day); return; } // in-memory mode keeps its counters
    let st = null;
    try { st = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { st = null; }
    if (!st || st.day !== day) st = this._fresh(day);
    for (const m of Object.keys(this.registry)) st.models[m] ??= { used: 0 };
    this.state = st;
  }
  _save() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2));
    fs.renameSync(tmp, this.file);
  }
  limit(model) { return Math.max(0, Math.floor(this.registry[model].rpd * (1 - this.reserveFraction))); }
  used(model) { this._load(); return this.state.models[model].used; }
  remaining(model) { this._load(); return Math.max(0, this.limit(model) - this.state.models[model].used); }
  tierRemaining(tier) { return Object.keys(this.registry).filter((m) => this.registry[m].tier === tier).reduce((n, m) => n + this.remaining(m), 0); }
  reserve(model) {
    this._load();
    if (this.remaining(model) <= 0) return false;
    this.state.models[model].used++;
    this._save();
    return true;
  }
  refund(model) { this._load(); const m = this.state.models[model]; if (m.used > 0) { m.used--; this._save(); } }
  exhaust(model) { this._load(); this.state.models[model].used = this.limit(model); this._save(); }
  summary() {
    this._load();
    return { day: this.state.day, models: Object.fromEntries(Object.keys(this.registry).map((m) => [m, { used: this.state.models[m].used, limit: this.limit(m), remaining: this.remaining(m), tier: this.registry[m].tier }])) };
  }
}

/** Per-resume call budget so one resume can never starve the others of the day's quota. */
export class RunBudget {
  constructor(max = { lite: 60, standard: 2, premium: 1 }) { this.max = { lite: 0, standard: 0, premium: 0, ...max }; this.used = { lite: 0, standard: 0, premium: 0 }; }
  canUse(tier) { return this.used[tier] < this.max[tier]; }
  record(tier) { this.used[tier]++; }
  left(tier) { return Math.max(0, this.max[tier] - this.used[tier]); }
  /** Build a fair per-resume budget from what is left today and how many resumes you still intend to make. */
  static plan(ledger, resumesLeft = 15, { safety = 0.9, liteCap = 60, heavyCap = 4 } = {}) {
    const per = (tier, cap) => Math.min(cap, Math.floor((ledger.tierRemaining(tier) * safety) / Math.max(1, resumesLeft)));
    return new RunBudget({ lite: per('lite', liteCap), standard: per('standard', heavyCap), premium: per('premium', heavyCap) });
  }
}
