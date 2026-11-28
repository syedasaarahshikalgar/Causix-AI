// The ONE place LLM providers are touched. Swapping provider = change LLM_PROVIDERS in .env.
// Tries each configured provider in order and falls through on errors or rate limits; "mock" is the last resort.
import { config } from "../config.js";
import { execution } from "../lib/execution.js";

export const NO_PROVIDER = "No LLM provider is configured. Add GEMINI_API_KEY or GROQ_API_KEY to backend/.env (or run Ollama) to enable AI features.";

async function post(url, body, headers = {}) {
  const signal = execution.getStore()?.signal;
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(60000)]) : AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

const providers = {
  gemini: {
    ready: () => Boolean(config.geminiKey),
    run: async ({ system, prompt, json }) => {
      const data = await post(
        `https://generativelanguage.googleapis.com/v1beta/models/${config.geminiModel}:generateContent`,
        { systemInstruction: system ? { parts: [{ text: system }] } : undefined, contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2, ...(json ? { responseMimeType: "application/json" } : {}) } },
        { "x-goog-api-key": config.geminiKey },
      );
      return data.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") ?? "";
    },
  },
  groq: {
    ready: () => Boolean(config.groqKey),
    run: async ({ system, prompt, json }) => {
      const data = await post(
        "https://api.groq.com/openai/v1/chat/completions",
        { model: config.groqModel, temperature: 0.2, messages: [...(system ? [{ role: "system", content: system }] : []), { role: "user", content: prompt }], ...(json ? { response_format: { type: "json_object" } } : {}) },
        { Authorization: `Bearer ${config.groqKey}` },
      );
      return data.choices?.[0]?.message?.content ?? "";
    },
  },
  ollama: {
    ready: () => Boolean(config.ollamaUrl),
    run: async ({ system, prompt, json }) => {
      const data = await post(`${config.ollamaUrl.replace(/\/$/, "")}/api/generate`, { model: config.ollamaModel, system, prompt, stream: false, ...(json ? { format: "json" } : {}) });
      return data.response ?? "";
    },
  },
};

/** generate({ system, prompt, json? }) -> string. Never throws: returns NO_PROVIDER text when nothing worked. */
export async function generate(request) {
  for (const name of config.llmProviders) {
    const p = providers[name];
    if (!p?.ready()) continue;
    try {
      const text = await p.run(request);
      if (text) return text;
    } catch (err) {
      execution.getStore()?.signal?.throwIfAborted();
      console.warn(`[llm] ${name} failed, trying the next provider: ${err.message.split("\n")[0]}`);
    }
  }
  return NO_PROVIDER;
}

/** Like generate, but parses a JSON object from the reply. Returns null if there is no usable JSON. */
export async function generateJson(request) {
  const text = await generate({ ...request, json: true });
  if (text === NO_PROVIDER) return null;
  try {
    return JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? text);
  } catch {
    return null;
  }
}

export const llmConfigured = () => config.llmProviders.some((n) => providers[n]?.ready());
