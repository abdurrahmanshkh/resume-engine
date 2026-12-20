import { GoogleGenAI } from '@google/genai';

/**
 * Thin adapter over the official @google/genai SDK.
 *  - default: Interactions API (client.interactions.create), the API the Gemini docs recommend for all new code
 *  - fallback: generateContent (legacy, still supported) via { api: 'generateContent' }
 * Gemini 3.x/4 note: temperature/top_p/top_k are intentionally never sent.
 * `omit` lets the router strip optional fields (thinking, store, max tokens) when a model rejects them.
 */
export class GeminiClient {
  constructor({ apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY, api = 'interactions', sdk, store = false } = {}) {
    if (!sdk && !apiKey) throw new Error('Set GEMINI_API_KEY (free key from https://aistudio.google.com/apikey) or run offline.');
    this.ai = sdk || new GoogleGenAI({ apiKey });
    this.api = api;
    this.store = store;
  }

  /**
   * @param {object} p {model, system, parts:[{text}|{pdf:Buffer}], schema?, thinking?, maxOutputTokens?, omit?:Set<string>}
   * @returns {Promise<{text:string, usage:any}>}
   */
  async generate({ model, system, parts, schema, thinking, maxOutputTokens, omit = new Set(), signal }) {
    return this.api === 'generateContent'
      ? this._legacy({ model, system, parts, schema, thinking, maxOutputTokens, omit })
      : this._interactions({ model, system, parts, schema, thinking, maxOutputTokens, omit, signal });
  }

  async _interactions({ model, system, parts, schema, thinking, maxOutputTokens, omit }) {
    const input = parts.length === 1 && parts[0].text !== undefined
      ? parts[0].text
      : parts.map((p) => (p.pdf ? { type: 'document', data: Buffer.from(p.pdf).toString('base64'), mime_type: 'application/pdf' } : { type: 'text', text: p.text }));
    const req = { model, input };
    if (system) req.system_instruction = system;
    const gc = {};
    if (thinking && !omit.has('thinking')) gc.thinking_level = thinking;
    if (maxOutputTokens && !omit.has('max_output_tokens')) gc.max_output_tokens = maxOutputTokens;
    if (Object.keys(gc).length) req.generation_config = gc;
    if (schema) req.response_format = { type: 'text', mime_type: 'application/json', schema };
    if (!this.store && !omit.has('store')) req.store = false; // keep resumes out of server-side interaction history
    const interaction = await this.ai.interactions.create(req);
    return { text: interaction.output_text ?? '', usage: interaction.usage ?? interaction.usage_metadata ?? null };
  }

  async _legacy({ model, system, parts, schema, thinking, maxOutputTokens, omit }) {
    const contents = parts.map((p) => (p.pdf ? { inlineData: { data: Buffer.from(p.pdf).toString('base64'), mimeType: 'application/pdf' } } : { text: p.text }));
    const config = {};
    if (system) config.systemInstruction = system;
    if (schema) { config.responseMimeType = 'application/json'; config.responseJsonSchema = schema; }
    if (thinking && !omit.has('thinking')) config.thinkingConfig = { thinkingLevel: thinking };
    if (maxOutputTokens && !omit.has('max_output_tokens')) config.maxOutputTokens = maxOutputTokens;
    const res = await this.ai.models.generateContent({ model, contents: [{ role: 'user', parts: contents }], config });
    return { text: res.text ?? '', usage: res.usageMetadata ?? null };
  }
}
