import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHostedApp } from '../../hosted/service.js';
import { HostedDatabase } from '../../hosted/database.js';
import { localSqlClient } from '../../hosted/local-database.js';

test('hosted folder analysis works without Docker and isolates accounts, reports and sessions', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'causix-hosted-'));
  const client = localSqlClient(path.join(dir, 'hosted.sqlite'));
  const database = new HostedDatabase(client);
  await database.ready;
  const server = http.createServer(createHostedApp(database));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = (route, body, cookie) => fetch(base + '/api' + route, { method: body ? 'POST' : 'GET', headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const password = 'Test-only source password!';
  const signup = async name => {
    const response = await request('/auth/signup', { name, email: `${name}@example.test`, password, confirmPassword: password });
    assert.equal(response.status, 201);
    return response.headers.get('set-cookie').split(';')[0];
  };
  try {
    assert.equal((await request('/scans')).status, 401);
    const alice = await signup('Alice'), bob = await signup('Bob');
    assert.equal((await request('/personal/birthday')).status, 401);
    assert.equal((await request('/personal/birthday', null, alice)).status, 404);
    for (const email of ['syedasaara5@gmail.com', 'zain6060khan@gmail.com']) {
      const response = await request('/auth/signup', { name: 'Birthday reader', email, password, confirmPassword: password });
      const cookie = response.headers.get('set-cookie').split(';')[0];
      const letter = await request('/personal/birthday', null, cookie);
      assert.equal(letter.status, 200);
      assert.match(letter.headers.get('cache-control'), /private, no-store/);
      assert.equal((await letter.json()).name, 'Saarah');
      await request('/auth/logout', {}, cookie);
      assert.equal((await request('/personal/birthday', null, cookie)).status, 401);
    }

    const runtime = await (await request('/runtime/status', null, alice)).json();
    assert.equal(runtime.ready, true); assert.equal(runtime.mode, 'hosted');
    const upload = await request('/projects/import', { name: 'demo-app', files: [{ path: 'index.html', content: '<html><img src="missing.png"><a href="https://example.com" target="_blank">Visit</a></html>' }] }, alice);
    assert.equal(upload.status, 201);
    const project = await upload.json();
    assert.equal(project.supported, true);
    assert.equal((await request('/projects/preflight', { projectId: project.id }, bob)).status, 404);
    const scanResponse = await request('/scans', { projectId: project.id }, alice);
    assert.equal(scanResponse.status, 201);
    const scan = await scanResponse.json();
    assert.equal(scan.status, 'completed'); assert.equal(scan.analysis.browser, 'unavailable');
    assert.ok(scan.counts.total > 0);
    assert.equal((await (await request('/scans', null, bob)).json()).length, 0);
    for (const route of [`/scans/${scan.id}`, `/scans/${scan.id}/events`, `/scans/${scan.id}/report`, `/bugs?scanId=${scan.id}`, `/patches?scanId=${scan.id}`]) assert.equal((await request(route, null, bob)).status, 404, route);
    const report = await (await request(`/scans/${scan.id}/report`, null, alice)).json();
    assert.ok(report.bugs.length); assert.equal(report.patches[0].status, 'needs-review');
    const repeat = await (await request('/scans', { projectId: project.id }, alice)).json();
    assert.equal(repeat.regression.previousScanId, scan.id);
    assert.equal(repeat.regression.recurring.length, report.bugs.length);
    const html = await request(`/scans/${scan.id}/report?format=html`, null, alice);
    assert.match(html.headers.get('content-type'), /text\/html/);
    assert.match(await html.text(), /No browser/);
    assert.equal((await request('/projects/import', { name: 'Bad', files: [{ path: '.env', content: 'secret' }] }, alice)).status, 400);
    const remove = cookie => fetch(base + `/api/scans/${scan.id}`, { method: 'DELETE', headers: { Cookie: cookie } });
    assert.equal((await remove(bob)).status, 404);
    assert.equal((await remove(alice)).status, 200);
    assert.ok(!(await (await request('/scans', null, alice)).json()).some(s => s.id === scan.id));
    assert.equal((await (await request('/scans?deleted=true', null, alice)).json())[0].id, scan.id);
    assert.deepEqual(await (await request('/scans?deleted=true', null, bob)).json(), []);
    for (const route of [`/scans/${scan.id}`, `/scans/${scan.id}/report`, `/scans/${scan.id}/events`, `/bugs?scanId=${scan.id}`, `/patches?scanId=${scan.id}`]) assert.equal((await request(route, null, alice)).status, 404, route);
    assert.equal((await request(`/regression?scanId=${repeat.id}`, null, alice)).status, 200);
    assert.equal((await request(`/scans/${scan.id}/restore`, {}, bob)).status, 404);
    assert.equal((await request(`/scans/${scan.id}/restore`, {}, alice)).status, 200);
    assert.equal((await request(`/scans/${scan.id}`, null, alice)).status, 200);
    await request('/auth/logout', {}, alice);
    assert.equal((await request('/scans', null, alice)).status, 401);
    // Reopen the same SQLite file, simulating a cold function with persisted storage.
    const secondClient = localSqlClient(path.join(dir, 'hosted.sqlite'));
    const second = new HostedDatabase(secondClient); await second.ready;
    const bobUser = await second.session(bob.split('=')[1]);
    assert.equal(bobUser.name, 'Bob');
    secondClient.close();
  } finally {
    await new Promise(resolve => server.close(resolve));
    client.close(); fs.rmSync(dir, { recursive: true, force: true });
  }
});


test('hosted preview startup can revoke all sessions without deleting accounts or run history', async () => {
  const client = localSqlClient();
  const database = new HostedDatabase(client);
  try {
    const password = 'Preview-only passphrase!';
    const user = await database.signup({ name: 'Preview', email: 'preview@example.test', password, confirmPassword: password });
    const token = await database.newSession(user);
    await database.put('scans', { id: 'saved-run', createdAt: new Date().toISOString() }, user.uid);
    assert.equal((await database.session(token)).uid, user.uid);
    await database.revokeAllSessions();
    assert.equal(await database.session(token), null);
    assert.equal((await database.login({ email: user.email, password })).uid, user.uid);
    assert.equal((await database.get('scans', 'saved-run', user.uid)).id, 'saved-run');
    assert.equal((await database.session(await database.newSession(user))).uid, user.uid);
  } finally { client.close(); }
});
