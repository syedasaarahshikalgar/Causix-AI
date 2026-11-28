import test from 'node:test';
import assert from 'node:assert/strict';
import { createLlmClient, NO_PROVIDER } from '../../backend/src/llm/index.js';
import { createAiTransport } from '../../shared/ai-transport.js';
import { DEFAULT_GEMINI_MODEL, geminiGenerationConfig } from '../../shared/gemini.js';
import { withExecution } from '../../backend/src/lib/execution.js';
const settings = { llmProviders: ['gemini', 'groq'], geminiKey: 'test-key', geminiModel: DEFAULT_GEMINI_MODEL, groqKey: 'test-groq', groqModel: 'test-model' };
const logger = { warn() {} };

test('local Gemini uses the selected alias, minimal thinking and returns actual model metadata', async () => {
  let sent;
  const client = createLlmClient({ settings, logger, fetchImpl: async (url, options) => {
    sent = { url, body: JSON.parse(options.body) };
    return Response.json({ candidates: [{ content: { parts: [{ thought: true, text: 'private reasoning' }, { text: 'The value is undefined.' }] } }] });
  } });
  assert.deepEqual(await client.generateWithMetadata({ prompt: 'Explain' }), { text: 'The value is undefined.', provider: 'gemini', model: 'gemini-flash-lite-latest' });
  assert.match(sent.url, /gemini-flash-lite-latest:generateContent$/);
  assert.equal(sent.body.generationConfig.thinkingConfig.thinkingLevel, 'MINIMAL');
  assert.ok(sent.body.generationConfig.maxOutputTokens <= 2048);
  assert.equal(sent.body.tools, undefined);
  assert.equal(geminiGenerationConfig('gemini-2.0-flash').thinkingConfig, undefined);
});

test('503 retry recovers, then a provider outage is skipped during cooldown', async () => {
  let currentTime = 0, calls = 0, recovered = false;
  const waits = [];
  const client = createLlmClient({ settings, logger, now: () => currentTime, sleep: async ms => { waits.push(ms); currentTime += ms; }, fetchImpl: async url => {
    calls++;
    if (url.includes('googleapis') && !recovered) return new Response('', { status: 503 });
    return url.includes('groq') ? Response.json({ choices: [{ message: { content: 'Groq fallback' } }] }) : Response.json({ candidates: [{ content: { parts: [{ text: 'Gemini recovered' }] } }] });
  } });
  assert.equal(await client.generate({ prompt: 'Explain' }), 'Groq fallback');
  assert.equal(calls, 3); assert.deepEqual(waits, [400]);
  assert.equal(await client.generate({ prompt: 'Next finding' }), 'Groq fallback');
  assert.equal(calls, 4);
  currentTime += 60001; recovered = true;
  assert.equal(await client.generate({ prompt: 'Try later' }), 'Gemini recovered');
  assert.equal(calls, 5);
});

test('a single transient 503 retries once and succeeds', async () => {
  let calls = 0;
  const transport = createAiTransport({ sleep: async () => {}, fetchImpl: async () => ++calls === 1 ? new Response('', { status: 503 }) : Response.json({ ok: true }) });
  assert.deepEqual(await transport.post({ key: 'gemini:test', url: 'https://example.test', body: {} }), { ok: true });
  assert.equal(calls, 2);
});

test('timeouts do not repeat for every finding and never expose credentials or provider bodies', async () => {
  let calls = 0; const logs = [];
  const client = createLlmClient({ settings: { ...settings, llmProviders: ['gemini'] }, logger: { warn: message => logs.push(message) }, fetchImpl: async () => { calls++; throw new DOMException('private-key-or-error-body', 'TimeoutError'); } });
  for (let i = 0; i < 7; i++) assert.equal(await client.generate({ prompt: 'Explain' }), NO_PROVIDER);
  assert.equal(calls, 1); assert.equal(logs.length, 1);
  assert.doesNotMatch(logs[0], /private-key-or-error-body|test-key/);
});

test('request deadlines cover stalled network requests and cancellation is propagated', async () => {
  const transport = createAiTransport({ fetchImpl: async (_url, options) => new Promise((_, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true })) });
  const keepingTestAlive = setTimeout(() => {}, 1000);
  try { await assert.rejects(transport.post({ key: 'timeout', url: 'https://example.test', body: {}, timeoutMs: 15 }), /timed out/); }
  finally { clearTimeout(keepingTestAlive); }
  const controller = new AbortController(); controller.abort(new Error('User cancelled scan'));
  const client = createLlmClient({ settings, logger, fetchImpl: async () => { throw new Error('Must not be called'); } });
  await assert.rejects(withExecution(controller.signal, () => client.generate({ prompt: 'Explain' })), /User cancelled/);
});


test('local scan budget includes retries and minute budget blocks excess requests', async () => {
  let calls = 0;
  const client = createLlmClient({ settings, logger, sleep: async () => {}, fetchImpl: async () => {
    calls++;
    if (calls === 1) return new Response('', { status: 503 });
    return Response.json({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] });
  } });
  await withExecution(new AbortController().signal, async () => {
    for (let i = 0; i < 3; i++) assert.equal(await client.generate({ prompt: 'Explain' }), 'OK');
    assert.equal(await client.generate({ prompt: 'Over scan budget' }), NO_PROVIDER);
  });
  assert.equal(calls, 4);
  assert.equal(await client.generate({ prompt: 'Snippet' }), 'OK');
  assert.equal(await client.generate({ prompt: 'Over minute budget' }), NO_PROVIDER);
  assert.equal(calls, 5);
});
