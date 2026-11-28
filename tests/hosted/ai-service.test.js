import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHostedApp } from '../../hosted/service.js';
import { HostedDatabase } from '../../hosted/database.js';
import { localSqlClient } from '../../hosted/local-database.js';
import { createHostedAi } from '../../hosted/ai.js';

test('hosted AI requires consent, isolates scan access and persists bounded retry history', async () => {
  const client = localSqlClient(), database = new HostedDatabase(client);
  await database.ready;
  let calls = 0, invalidPatch = false;
  const ai = createHostedAi({ env: { GROQ_API_KEY: 'test-only-secret' }, fetchImpl: async (_url, options) => {
    calls++;
    const input = JSON.parse(JSON.parse(options.body).messages[1].content);
    const output = input.findings ? JSON.stringify({ findings: input.findings.map(f => ({ id: f.id, explanation: 'The identifier is not defined in this source.', fix: { search: invalidPatch ? 'does not exist' : 'const total = missing;', replace: 'const total = 0;', explanation: 'Provide a default value; confirm intended behavior.' } })) }) : 'This snippet reads an undeclared identifier. No tests were run.';
    return Response.json({ choices: [{ message: { content: output } }] });
  } });
  const server = http.createServer(createHostedApp(database, { ai }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const request = (route, body, cookie) => fetch(base + route, { method: body ? 'POST' : 'GET', headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const signup = async name => {
    const password = 'Test-only hosted AI password';
    const response = await request('/auth/signup', { name, email: `${name}@example.test`, password, confirmPassword: password });
    return response.headers.get('set-cookie').split(';')[0];
  };
  try {
    const alice = await signup('Alice'), bob = await signup('Bob');
    const runtime = await (await request('/runtime/status', null, alice)).json();
    assert.equal(runtime.ai.configured, true); assert.doesNotMatch(JSON.stringify(runtime), /test-only-secret/);
    const project = await (await request('/projects/import', { name: 'Small app', files: [{ path: 'main.js', content: 'const total = missing;\nconsole.log(total);' }] }, alice)).json();
    const plain = await (await request('/scans', { projectId: project.id }, alice)).json();
    assert.equal(calls, 0); assert.equal(plain.analysis.ai.status, 'disabled');
    const scan = await (await request('/scans', { projectId: project.id, allowAi: true, maxPatches: 1, maxAttempts: 2 }, alice)).json();
    assert.equal(calls, 1); assert.equal(scan.analysis.ai.status, 'completed');
    const findings = await (await request(`/bugs?scanId=${scan.id}`, null, alice)).json();
    const bug = findings.bugs[0]; assert.equal(bug.explanationMethod, 'llm'); assert.equal(bug.aiAttempts.length, 1);
    assert.equal((await request(`/bugs/${bug.id}/fix`, { scanId: scan.id, allowAi: true }, bob)).status, 404);
    assert.equal((await request(`/bugs/${bug.id}/fix`, { scanId: scan.id }, alice)).status, 400);
    assert.equal(calls, 1);
    const retry = await request(`/bugs/${bug.id}/fix`, { scanId: scan.id, allowAi: true }, alice);
    assert.equal(retry.status, 200); assert.ok((await retry.json()).patch);
    assert.equal(calls, 2);
    const exhausted = await request(`/bugs/${bug.id}/fix`, { scanId: scan.id, allowAi: true }, alice);
    assert.equal(exhausted.status, 409); assert.equal(calls, 2);
    const report = await (await request(`/scans/${scan.id}/report`, null, alice)).json();
    assert.equal(report.aiAttempts[bug.id].length, 2); assert.equal(report.patches[0].attempts.length, 2);
    assert.equal(report.patches[0].status, 'needs-review');
    assert.equal((await request('/chat', { message: 'Explain', snippet: 'missing();' }, alice)).status, 400);
    const snippet = await request('/chat', { message: 'Explain', snippet: 'missing();', allowAi: true }, alice);
    assert.equal(snippet.status, 200); assert.equal((await snippet.json()).verified, false); assert.equal(calls, 3);
    const failedScan = await (await request('/scans', { projectId: project.id, allowAi: true, maxPatches: 1, maxAttempts: 2 }, alice)).json();
    const failedBugs = await (await request(`/bugs?scanId=${failedScan.id}`, null, alice)).json();
    invalidPatch = true;
    const failedRetry = await request(`/bugs/${failedBugs.bugs[0].id}/fix`, { scanId: failedScan.id, allowAi: true }, alice);
    assert.equal((await failedRetry.json()).patch, null);
    const failedReport = await (await request(`/scans/${failedScan.id}/report`, null, alice)).json();
    assert.equal(failedReport.patches[0].attempts.length, 2);
    assert.match(failedReport.patches[0].attempts[1].reason, /rejected/);
    assert.match(failedReport.patches[0].diff, /const total = 0/);
    const actualLimit = database.limit.bind(database), beforeLimit = calls;
    database.limit = async (key, ...args) => {
      if (key.startsWith('ai:')) throw Object.assign(new Error('Limit'), { status: 429 });
      return actualLimit(key, ...args);
    };
    const limited = await request('/scans', { projectId: project.id, allowAi: true }, alice);
    assert.equal(limited.status, 201);
    assert.equal((await limited.json()).analysis.ai.status, 'rate-limited'); assert.equal(calls, beforeLimit);
    database.limit = actualLimit;
    // Persistent lease rejects concurrent mutations and is released on failure.
    await database.withLease(`ai:${scan.id}`, async () => {
      const locked = await request(`/bugs/${bug.id}/fix`, { scanId: scan.id, allowAi: true }, alice);
      assert.equal(locked.status, 409);
    });
  } finally { await new Promise(resolve => server.close(resolve)); client.close(); }
});
