// Model registry. IDs and thinking-level rules come from the Gemini API docs (Dec 2026):
//  - Gemini 3.x / 4 models: do NOT send temperature/top_p/top_k; control reasoning with thinking_level.
//  - gemini-3.5-flash-lite / gemini-3.1-flash-lite: "minimal" supported (cheapest, fastest).
//  - gemini-3.8-flash: "minimal" NOT supported (low | medium | high).  gemini-4-hydrogen: low | medium | high | xhigh (MINIMAL -> HTTP 400).
// Free-tier quotas (requests/day) are the ones configured by the user; RPM is not published in the docs for the free tier,
// so it is a conservative, adaptive default (the router slows down automatically when it sees a 429).
export const MODELS = {
  'gemini-3.5-flash-lite': { tier: 'lite', rpd: 500, rpm: 12, thinking: { light: 'minimal', deep: 'low', allowed: ['minimal', 'low', 'medium', 'high'] } },
  'gemini-3.1-flash-lite': { tier: 'lite', rpd: 500, rpm: 12, thinking: { light: 'minimal', deep: 'low', allowed: ['minimal', 'low', 'medium', 'high'] } },
  'gemini-3.6-flash': { tier: 'standard', rpd: 20, rpm: 5, thinking: { light: 'low', deep: 'medium', allowed: ['minimal', 'low', 'medium', 'high'] } },
  'gemini-3.8-flash': { tier: 'standard', rpd: 20, rpm: 5, thinking: { light: 'low', deep: 'medium', allowed: ['low', 'medium', 'high'] } },
  'gemini-4-hydrogen': { tier: 'premium', rpd: 20, rpm: 5, thinking: { light: 'low', deep: 'medium', allowed: ['low', 'medium', 'high', 'xhigh'] } },
};

export const TIERS = ['lite', 'standard', 'premium'];
export const modelsOfTier = (registry, tier) => Object.keys(registry).filter((m) => registry[m].tier === tier);

export function thinkingFor(modelSpec, depth = 'light') {
  const t = modelSpec.thinking;
  if (!t) return undefined;
  if (t.allowed.includes(depth)) return depth;
  return depth === 'deep' ? t.deep : t.light;
}
