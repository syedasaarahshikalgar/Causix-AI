// Local agents share one bounded provider adapter. Credentials never leave the server.
import { config } from '../config.js';
import { execution } from '../lib/execution.js';
import { createAiTransport, AiRequestError } from '../../../shared/ai-transport.js';
import { geminiGenerationConfig } from '../../../shared/gemini.js';

export const NO_PROVIDER = 'AI assistance is currently unavailable. Check the configured provider, model and quota. Source checks can continue without AI.';

export function createLlmClient({ settings = config, fetchImpl, sleep, now, logger = console } = {}) {
  const transport = createAiTransport({ fetchImpl, sleep, now });
  const clock = now || (() => Date.now());
  let recent = [];
  function reserveRequest() {
    const context = execution.getStore();
    recent = recent.filter(time => time > clock() - 60000);
    if (recent.length >= (settings.aiMaxRequestsPerMinute || 5) || (context && (context.aiCalls || 0) >= (settings.aiMaxRequestsPerScan || 4))) throw new AiRequestError('budget');
    recent.push(clock());
    if (context) context.aiCalls = (context.aiCalls || 0) + 1;
  }
  const providers = {
    gemini: { ready: () => Boolean(settings.geminiKey), model: () => settings.geminiModel,
      request: ({ system, prompt, json, maxOutputTokens }) => ({
        url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(settings.geminiModel)}:generateContent`,
        headers: { 'x-goog-api-key': settings.geminiKey },
        body: { systemInstruction: system ? { parts: [{ text: system }] } : undefined, contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: geminiGenerationConfig(settings.geminiModel, { json, maxOutputTokens: Math.min(2048, maxOutputTokens || (json ? 2048 : 768)) }) },
      }), text: data => data.candidates?.[0]?.content?.parts?.filter(p => !p.thought).map(p => p.text || '').join('') || '' },
    groq: { ready: () => Boolean(settings.groqKey), model: () => settings.groqModel,
      request: ({ system, prompt, json, maxOutputTokens }) => ({ url: 'https://api.groq.com/openai/v1/chat/completions', headers: { Authorization: `Bearer ${settings.groqKey}` }, body: { model: settings.groqModel, temperature: 0.2, max_completion_tokens: Math.min(2048, maxOutputTokens || (json ? 2048 : 768)), messages: [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: prompt }], ...(json ? { response_format: { type: 'json_object' } } : {}) } }), text: data => data.choices?.[0]?.message?.content || '' },
    ollama: { ready: () => Boolean(settings.ollamaUrl), model: () => settings.ollamaModel,
      request: ({ system, prompt, json, maxOutputTokens }) => ({ url: `${settings.ollamaUrl.replace(/\/$/, '')}/api/generate`, body: { model: settings.ollamaModel, system, prompt, stream: false, options: { num_predict: Math.min(2048, maxOutputTokens || (json ? 2048 : 768)) }, ...(json ? { format: 'json' } : {}) } }), text: data => data.response || '' },
  };
  async function detailed(request) {
    const cancellation = execution.getStore()?.signal;
    cancellation?.throwIfAborted();
    const deadline = AbortSignal.timeout(24000);
    const signal = cancellation ? AbortSignal.any([cancellation, deadline]) : deadline;
    for (const name of settings.llmProviders) {
      const provider = providers[name];
      if (!provider?.ready() || signal.aborted) continue;
      const model = provider.model(), key = `${name}:${model}`;
      if (transport.blocked(key)) continue;
      try {
        const data = await transport.post({ key, ...provider.request(request), signal, timeoutMs: 12000, beforeRequest: reserveRequest });
        const text = provider.text(data);
        if (typeof text === 'string' && text.trim() && text.length <= 32000) return { text, provider: name, model };
      } catch (err) {
        cancellation?.throwIfAborted();
        if (err.code === 'budget') break;
        if (deadline.aborted) break;
        if (err.code !== 'cooldown') logger.warn(`[llm] ${name}: ${err.message}; temporarily paused. Trying an available fallback.`);
      }
    }
    return null;
  }
  const generate = async request => (await detailed(request))?.text || NO_PROVIDER;
  return {
    generate,
    generateWithMetadata: detailed,
    async generateJson(request) {
      const text = await generate({ ...request, json: true });
      if (text === NO_PROVIDER) return null;
      try { return JSON.parse(text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')); }
      catch { return null; }
    },
    llmConfigured: () => settings.llmProviders.some(name => providers[name]?.ready()),
  };
}
const client = createLlmClient();
export const generate = request => client.generate(request);
export const generateWithMetadata = request => client.generateWithMetadata(request);
export const generateJson = request => client.generateJson(request);
export const llmConfigured = () => client.llmConfigured();
