export class RouterError extends Error { constructor(msg, info = {}) { super(msg); this.name = 'RouterError'; Object.assign(this, info); } }

/** Normalise SDK / HTTP errors into {kind, status, retryAfterMs, daily, message}. */
export function normalizeError(err) {
  let message = String(err?.message ?? err ?? '');
  let status = Number(err?.status ?? err?.code ?? err?.error?.code ?? err?.response?.status) || 0;
  try { const j = JSON.parse(message); if (j?.error) { message = j.error.message || message; status = status || Number(j.error.code) || 0; if (j.error.details) message += ' ' + JSON.stringify(j.error.details); if (j.error.status) message += ' ' + j.error.status; } } catch { /* plain text */ }
  if (err?.details) { try { message += ' ' + JSON.stringify(err.details); } catch { /* ignore */ } }
  const retry = message.match(/retry(?:Delay|[_\s-]*after|\s+in)?["':\s]*([0-9]+(?:\.[0-9]+)?)\s*(ms|s|sec|seconds)?/i);
  const retryAfterMs = retry ? Math.ceil(parseFloat(retry[1]) * (retry[2] === 'ms' ? 1 : 1000)) : undefined;
  const daily = /perday|per day|requestsperday|daily|RPD/i.test(message);
  let kind = 'unknown';
  if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(message)) kind = daily ? 'quota' : 'rate';
  else if (status === 500 || status === 502 || status === 503 || status === 504 || /UNAVAILABLE|overloaded|DEADLINE_EXCEEDED|INTERNAL/i.test(message)) kind = 'server';
  else if (status === 401 || status === 403 || /API key|PERMISSION_DENIED|UNAUTHENTICATED/i.test(message)) kind = 'auth';
  else if (status === 400 || status === 404 || /INVALID_ARGUMENT|not supported|unsupported|unknown name/i.test(message)) kind = 'bad_request';
  else if (/ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|fetch failed|network|socket/i.test(message)) kind = 'network';
  return { kind, status, retryAfterMs, daily, message };
}

export function parseJsonLoose(text) {
  if (typeof text !== 'string') throw new Error('empty response');
  let s = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  try { return JSON.parse(s); } catch { /* fall through */ }
  const a = s.search(/[\[{]/);
  const b = Math.max(s.lastIndexOf('}'), s.lastIndexOf(']'));
  if (a >= 0 && b > a) return JSON.parse(s.slice(a, b + 1));
  throw new Error('response was not valid JSON');
}
