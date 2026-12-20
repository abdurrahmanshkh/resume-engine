import { MODELS, modelsOfTier, thinkingFor } from './models.js';
import { hash, DiskCache } from './cache.js';
import { normalizeError, parseJsonLoose, RouterError } from './errors.js';

const realSleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * ModelRouter: the single choke-point for every AI call.
 *  - spreads calls over the models of a tier (the two lite models share the load), tracking each model's remaining daily quota
 *  - paces requests per model (RPM, adaptive: slows down after any 429)
 *  - retries with back-off, honours the API's retryDelay, switches model on quota exhaustion
 *  - escalates to a stronger tier only if the lite tier fails (bounded by the per-resume RunBudget)
 *  - validates structured output; feeds problems back to the model for one corrective retry
 *  - content-addressed cache => retries and re-runs are free
 */
export class ModelRouter {
  constructor({ client, ledger, registry = MODELS, cache = new DiskCache(null), sleep = realSleep, now = Date.now, log = () => {}, maxAttemptsPerTier = { lite: 4, standard: 2, premium: 2 } } = {}) {
    Object.assign(this, { client, ledger, registry, cache, sleep, now, log, maxAttemptsPerTier });
    this.slot = Object.fromEntries(Object.keys(registry).map((m) => [m, 0]));    // next time a request may start (ms epoch)
    this.rpmScale = Object.fromEntries(Object.keys(registry).map((m) => [m, 1]));  // adaptive slow-down factor
    this.omit = Object.fromEntries(Object.keys(registry).map((m) => [m, new Set()]));
    this.stats = { calls: [], cacheHits: 0 };
  }

  _interval(model) { return (60000 / (this.registry[model].rpm * this.rpmScale[model])) * 1.05; }

  _pick(tier, excluded) {
    const t = this.now();
    const candidates = modelsOfTier(this.registry, tier).filter((m) => !excluded.has(m) && this.ledger.remaining(m) > 0);
    if (!candidates.length) return null;
    candidates.sort((a, b) => Math.max(this.slot[a], t) - Math.max(this.slot[b], t) || this.ledger.remaining(b) - this.ledger.remaining(a));
    const earliest = Math.max(this.slot[candidates[0]], t);
    const near = candidates.filter((m) => Math.max(this.slot[m], t) - earliest < 1500);
    near.sort((a, b) => this.ledger.remaining(b) / this.registry[b].rpd - this.ledger.remaining(a) / this.registry[a].rpd);
    return near[0];
  }

  async _acquireSlot(model) {
    const t = this.now();
    const start = Math.max(this.slot[model], t);
    this.slot[model] = start + this._interval(model);   // reserve synchronously: concurrent callers queue up behind each other
    if (start > t) await this.sleep(start - t);
  }

  /**
   * @param {object} req {task, tier, system, parts|prompt, schema, depth, maxOutputTokens, validate, escalate, budget, cacheable, pdf}
   * @returns {Promise<{data:any, model:string, tier:string, attempts:number, cached?:boolean}>}
   */
  async run(req) {
    const { task, tier = 'lite', system, schema, depth = 'light', maxOutputTokens, validate, escalate = [], budget, cacheable = true } = req;
    const baseParts = req.parts || [{ text: req.prompt }];
    const key = hash({ task, system, schema, parts: baseParts.map((p) => (p.pdf ? { pdf: hash(Buffer.from(p.pdf).toString('base64')) } : p)) });
    if (cacheable) {
      const hit = this.cache.get(key);
      if (hit !== undefined) { this.stats.cacheHits++; return { data: hit, model: 'cache', tier: 'cache', attempts: 0, cached: true }; }
    }
    const tiers = [tier, ...escalate.filter((x) => x !== tier)];
    let lastError = null, feedback = null, attempts = 0;
    for (const tr of tiers) {
      if (budget && !budget.canUse(tr)) { this.log(`budget: skipping tier ${tr} for ${task}`); continue; }
      const excluded = new Set((req.avoid || []).filter((m) => this.registry[m]?.tier === tr && modelsOfTier(this.registry, tr).length > 1));
      let tierAttempts = 0, adaptations = 0;
      while (tierAttempts < (this.maxAttemptsPerTier[tr] ?? 2)) {
        if (budget && !budget.canUse(tr)) break;
        const model = this._pick(tr, excluded);
        if (!model) break;
        await this._acquireSlot(model);
        if (!this.ledger.reserve(model)) { excluded.add(model); continue; }
        budget?.record(tr);
        const parts = feedback ? [...baseParts, { text: `\n\nYour previous answer had these problems. Fix them and answer again:\n- ${feedback.join('\n- ')}` }] : baseParts;
        const thinking = thinkingFor(this.registry[model], depth);
        const startedAt = this.now();
        try {
          const res = await this.client.generate({ model, system, parts, schema, thinking, maxOutputTokens, omit: this.omit[model] });
          this.stats.calls.push({ task, model, tier: tr, ms: this.now() - startedAt, ok: true });
          attempts++; tierAttempts++;
          let data;
          try { data = schema ? parseJsonLoose(res.text) : String(res.text ?? '').trim(); }
          catch (e) { feedback = [`Return ONLY valid JSON matching the schema (${e.message}).`]; lastError = e; continue; }
          const issues = validate ? validate(data) : null;
          if (issues && issues.length) { feedback = issues.slice(0, 8); lastError = new Error(`validation: ${issues[0]}`); excluded.clear(); continue; }
          if (cacheable) this.cache.set(key, data);
          return { data, model, tier: tr, attempts };
        } catch (err) {
          const n = normalizeError(err);
          this.stats.calls.push({ task, model, tier: tr, ms: this.now() - startedAt, ok: false, kind: n.kind, status: n.status });
          lastError = err;
          if (n.kind === 'quota') { this.ledger.exhaust(model); excluded.add(model); this.log(`quota exhausted for ${model}`); continue; }
          if (n.kind === 'rate') {
            this.ledger.refund(model);
            this.rpmScale[model] = Math.max(0.2, this.rpmScale[model] * 0.7);
            const wait = Math.min(n.retryAfterMs ?? 15000, 65000);
            this.slot[model] = Math.max(this.slot[model], this.now() + wait);
            excluded.add(model);
            this.log(`429 on ${model}, cooling ${wait}ms`);
            if (modelsOfTier(this.registry, tr).filter((m) => !excluded.has(m)).length === 0) { await this.sleep(wait); excluded.clear(); tierAttempts++; }
            continue;
          }
          if (n.kind === 'server' || n.kind === 'network') {
            tierAttempts++; attempts++;
            await this.sleep(Math.min(1000 * 2 ** tierAttempts, 20000));
            if (tierAttempts >= 2) excluded.add(model);
            continue;
          }
          if (n.kind === 'bad_request' && adaptations < 3) {
            // The model rejected an optional parameter (thinking level, store, max tokens): learn it and retry once without it.
            this.ledger.refund(model);
            const m = n.message.toLowerCase();
            const drop = m.includes('thinking') ? 'thinking' : m.includes('store') ? 'store' : m.includes('max_output') || m.includes('max output') ? 'max_output_tokens' : null;
            if (drop && !this.omit[model].has(drop)) { this.omit[model].add(drop); adaptations++; this.log(`${model}: dropping unsupported parameter ${drop}`); continue; }
          }
          throw new RouterError(`${task}: ${n.kind} error from ${model}: ${n.message.slice(0, 300)}`, { cause: err, kind: n.kind, status: n.status });
        }
      }
    }
    throw new RouterError(`${task}: all tiers exhausted or over budget${lastError ? ` (${lastError.message})` : ''}`, { cause: lastError, kind: 'exhausted' });
  }
}
