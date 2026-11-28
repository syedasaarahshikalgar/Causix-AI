import { setTimeout as delay } from 'node:timers/promises';

export class AiRequestError extends Error {
  constructor(code, status = null) {
    const labels = { budget: 'AI request budget reached', timeout: 'request timed out', network: 'network request failed', response: 'invalid provider response', cooldown: 'temporarily paused after a previous failure', http: `HTTP ${status}` };
    super(labels[code] || 'provider unavailable');
    this.code = code; this.status = status;
  }
}
const retryable = new Set([408, 429, 500, 502, 503, 504]);
export function createAiTransport({ fetchImpl = (...args) => fetch(...args), sleep = (ms, signal) => delay(ms, undefined, { signal }), now = () => Date.now() } = {}) {
  const cooldowns = new Map();
  const blocked = key => (cooldowns.get(key) || 0) > now();
  return {
    blocked,
    async post({ key, url, body, headers = {}, signal, timeoutMs = 12000, maxRetries = 1, cooldownMs = 60000, beforeRequest }) {
      signal?.throwIfAborted();
      if (blocked(key)) throw new AiRequestError('cooldown');
      const budget = AbortSignal.timeout(timeoutMs);
      const combined = signal ? AbortSignal.any([signal, budget]) : budget;
      const end = now() + timeoutMs;
      let last;
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          combined.throwIfAborted();
          beforeRequest?.();
          const response = await fetchImpl(url, { method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: combined });
          if (!response.ok) {
            last = new AiRequestError('http', response.status);
            const raw = response.headers.get('retry-after');
            const retryAfter = raw ? (/^\d+(?:\.\d+)?$/.test(raw) ? Number(raw) * 1000 : Math.max(0, Date.parse(raw) - now())) : 0;
            await response.body?.cancel().catch(() => {});
            const wait = Math.max(400 * (2 ** attempt), Number.isFinite(retryAfter) ? retryAfter : 0);
            // Long provider backoffs belong to the cooldown, not this request.
            if (retryable.has(response.status) && attempt < maxRetries && wait <= 1500 && wait < end - now()) {
              await sleep(wait, combined); continue;
            }
            if (retryAfter > cooldownMs) last.cooldownMs = Math.min(300000, retryAfter);
            throw last;
          }
          const reader = response.body?.getReader();
          if (!reader) throw new AiRequestError('response');
          const chunks = []; let size = 0;
          try {
            while (true) { const part = await reader.read(); if (part.done) break; size += part.value.length; if (size > 128 * 1024) throw new AiRequestError('response'); chunks.push(part.value); }
          } finally { await reader.cancel().catch(() => {}); }
          let data;
          try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
          catch { throw new AiRequestError('response'); }
          cooldowns.delete(key);
          return data;
        } catch (err) {
          signal?.throwIfAborted();
          if (err.code === 'budget') throw err;
          last = err instanceof AiRequestError ? err : new AiRequestError(budget.aborted || ['TimeoutError', 'AbortError'].includes(err.name) ? 'timeout' : 'network');
          // A timed-out request is not immediately repeated for every finding.
          break;
        }
      }
      cooldowns.set(key, now() + (last.cooldownMs || cooldownMs));
      throw last;
    },
  };
}
