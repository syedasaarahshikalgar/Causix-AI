import test from 'node:test';
import assert from 'node:assert/strict';
import { createHostedAi, AI_LIMITS } from '../../hosted/ai.js';
import { analyzeSources } from '../../hosted/analysis.js';
const files = [{ path: 'main.js', content: 'const total = missing;\nconsole.log(total);\n' }];
const result = () => analyzeSources({ files, scanId: 'ai-test' });
const reply = (id, fix = { search: 'const total = missing;', replace: 'const total = 0;', explanation: 'Initialize a default total.' }) => ({ findings: [{ id, explanation: 'The missing identifier is not declared in this source.', fix }] });

test('Gemini falls back to Groq, generating labeled explanations and unverified diffs', async () => {
  const scan = result(), calls = [];
  const ai = createHostedAi({ env: { GEMINI_API_KEY: 'test-gemini-secret', GROQ_API_KEY: 'test-groq-secret' }, fetchImpl: async (url, options) => {
    calls.push(url);
    assert.ok(options.signal instanceof AbortSignal);
    if (url.includes('googleapis')) { assert.equal(options.headers['x-goog-api-key'], 'test-gemini-secret'); return new Response('', { status: 429 }); }
    assert.equal(options.headers.Authorization, 'Bearer test-groq-secret');
    const body = JSON.parse(options.body);
    assert.equal(body.response_format.type, 'json_object');
    assert.ok(body.max_completion_tokens <= 2048);
    return Response.json({ choices: [{ message: { content: JSON.stringify(reply(scan.bugs[0].id)) } }] });
  } });
  const status = await ai.enhance({ result: scan, files, maxPatches: 1 });
  assert.equal(calls.length, 3);
  assert.equal(calls[0], 'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent');
  assert.equal(status.provider, 'groq'); assert.equal(status.explained, 1); assert.equal(status.patches, 1);
  assert.equal(scan.bugs[0].explanationMethod, 'llm');
  assert.equal(scan.patches[0].status, 'needs-review'); assert.equal(scan.patches[0].method, 'llm');
  assert.match(scan.patches[0].diff, /const total = 0/);
  assert.equal(scan.patches[0].attempts[0].baselineReproduced, false);
  assert.equal(scan.patches[0].attempts[0].outcome, 'unavailable');
  assert.doesNotMatch(JSON.stringify({ status, scan, runtime: ai.status() }), /test-groq-secret|test-gemini-secret/);
});

test('malformed model responses and invalid patches preserve deterministic findings', async () => {
  for (const output of ['not json', JSON.stringify({ findings: [{ id: 'another-user-finding', explanation: 'Wrong ID' }] }), JSON.stringify({ findings: [] })]) {
    const scan = result();
    const ai = createHostedAi({ env: { GEMINI_API_KEY: 'test-only' }, fetchImpl: async () => Response.json({ candidates: [{ content: { parts: [{ text: output }] } }] }) });
    const response = await ai.enhance({ result: scan, files });
    assert.equal(response.status, 'unavailable'); assert.equal(scan.bugs[0].explanationMethod, undefined); assert.equal(scan.patches.length, 0);
  }
  for (const fix of [
    { search: 'no match', replace: 'anything', explanation: 'Invalid search' },
    { search: 'const total = missing;', replace: 'const total = ;', explanation: 'Invalid syntax' },
  ]) {
    const scan = result();
    const ai = createHostedAi({ env: { GEMINI_API_KEY: 'test-only' }, fetchImpl: async () => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply(scan.bugs[0].id, fix)) }] } }] }) });
    const response = await ai.enhance({ result: scan, files });
    assert.equal(response.explained, 1); assert.equal(response.patches, 0); assert.equal(scan.patches.length, 0);
    assert.match(scan.aiAttempts[scan.bugs[0].id][0].reason, /rejected/);
  }
});

test('AI is optional, sends bounded snippets and honors detect-only patch limits', async () => {
  let called = false;
  const absent = createHostedAi({ env: {}, fetchImpl: () => { called = true; } });
  assert.equal((await absent.enhance({ result: result(), files })).status, 'not-configured'); assert.equal(called, false);
  const source = Array.from({ length: 10 }, (_, i) => ({ path: `file${i}.js`, content: `unknown${i}();` }));
  const scan = analyzeSources({ files: source, scanId: 'bounded' });
  const ai = createHostedAi({ env: { GROQ_API_KEY: 'test-only' }, fetchImpl: async (_url, options) => {
    const supplied = JSON.parse(JSON.parse(options.body).messages[1].content).findings;
    assert.equal(supplied.length, AI_LIMITS.findings);
    assert.ok(supplied.every(f => f.code.length <= 1000 && !f.suggestFix));
    return Response.json({ choices: [{ message: { content: JSON.stringify(reply(supplied[0].id, null)) } }] });
  } });
  await ai.enhance({ result: scan, files: source, maxPatches: 0 }); assert.equal(scan.patches.length, 0);
});

test('provider timeout produces an unavailable outcome without losing source checks', async () => {
  const ai = createHostedAi({ env: { GROQ_API_KEY: 'test-only' }, fetchImpl: async () => { throw new DOMException('timeout', 'TimeoutError'); } });
  const scan = result(); const response = await ai.enhance({ result: scan, files });
  assert.equal(response.status, 'unavailable'); assert.ok(scan.bugs.length > 0); assert.equal(scan.patches.length, 0);
});


test('hosted retries and fallbacks share a three-request ceiling', async () => {
  let calls = 0;
  const ai = createHostedAi({ env: { GEMINI_API_KEY: 'test-only', GROQ_API_KEY: 'test-only' }, fetchImpl: async () => { calls++; return new Response('', { status: 503 }); } });
  const response = await ai.enhance({ result: result(), files });
  assert.equal(response.status, 'unavailable');
  assert.equal(calls, 3);
});
