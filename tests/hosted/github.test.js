import test from 'node:test';
import assert from 'node:assert/strict';
import { githubFiles } from '../../hosted/service.js';

test('public import pins source downloads to a commit and filters secrets and symlinks', async t => {
  const commit = 'a'.repeat(40), calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push(url);
    assert.equal(options.redirect, 'error');
    if (url.endsWith('/commits/HEAD')) return Response.json({ sha: commit });
    if (url.includes('/git/trees/')) return Response.json({ sha: 'b'.repeat(40), tree: [
      { path: 'index.html', type: 'blob', size: 20, mode: '100644' },
      { path: '.env', type: 'blob', size: 20, mode: '100644' },
      { path: 'link.js', type: 'blob', size: 20, mode: '120000' },
    ] });
    assert.equal(url, `https://raw.githubusercontent.com/team/demo/${commit}/index.html`);
    return new Response('<html lang="en"></html>');
  });
  const result = await githubFiles('https://github.com/team/demo');
  assert.deepEqual(result.files.map(f => f.path), ['index.html']);
  assert.equal(calls.length, 3);
  await assert.rejects(githubFiles('http://127.0.0.1/private'), /public GitHub/);
});
