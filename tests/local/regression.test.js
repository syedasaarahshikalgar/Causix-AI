import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { config } from '../../backend/src/config.js';
import { initStore } from '../../backend/src/store.js';
import { computeRegression } from '../../agents/regression.js';

test('regression does not resolve unchecked pages or an unavailable dependency audit', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'causix-regression-'));
  const previousDir = config.dataDir; config.dataDir = dir;
  const store = await initStore({ local: true });
  try {
    const common = { local: true, projectKey: 'same-project', status: 'completed', request: { scope: 'full', pathPrefix: '/', maxPages: 5 } };
    await store.insert('scans', { ...common, id: 'before', startedAt: '2026-01-01' });
    const scan = { ...common, id: 'after', startedAt: '2026-01-02', pagesVisited: ['http://127.0.0.1:1234/checked.html'], analysis: { audit: 'unavailable' } };
    for (const bug of [
      { id: 'checked', source: 'runtime', type: 'uncaught-exception', page: '/checked.html' },
      { id: 'unchecked', source: 'runtime', type: 'uncaught-exception', page: '/not-visited.html' },
      { id: 'audit', source: 'static', type: 'static-audit', page: null },
      { id: 'lint', source: 'static', type: 'static-eslint', page: null },
    ]) await store.insert('bugs', { ...bug, scanId: 'before', fingerprint: bug.id });
    assert.deepEqual((await computeRegression(scan)).resolved.map(b => b.id).sort(), ['checked', 'lint']);
    assert.equal(await computeRegression({ ...scan, request: { ...scan.request, maxPages: 1 } }), null);
    assert.equal(await computeRegression({ ...scan, projectKey: 'another-project' }), null);
  } finally { store.flush(); config.dataDir = previousDir; fs.rmSync(dir, { recursive: true, force: true }); }
});
