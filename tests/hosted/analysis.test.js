import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeSources, validateFiles, inspectSources, safePath } from '../../hosted/analysis.js';

test('hosted source analyzer detects real source defects and never claims browser verification', () => {
  const files = validateFiles([
    { path: 'index.html', content: '<html><body><img src="missing.png"><button></button><a href="https://example.com" target="_blank">Visit</a><script src="main.js"></script></body></html>' },
    { path: 'main.js', content: 'unknownVariable();\ndebugger;' },
  ]);
  const result = analyzeSources({ files, scanId: 'test', maxPatches: 1 });
  assert.ok(result.bugs.some(b => b.title.includes('no-undef')));
  assert.ok(result.bugs.some(b => b.type === 'broken-image'));
  assert.ok(result.bugs.some(b => b.title.includes('accessible name')));
  assert.equal(result.patches.length, 1);
  assert.match(result.patches[0].diff, /rel="noopener"/);
  assert.equal(result.patches[0].attempts[0].outcome, 'unavailable');
  assert.equal(result.patches[0].attempts[0].baselineReproduced, false);
  assert.equal(result.patches[0].branch, undefined);
  assert.ok(result.bugs.every(b => b.source === 'static' && b.location.line > 0));
});
test('hosted imports reject unsafe, oversized and unsupported source snapshots', () => {
  for (const path of ['../secret', '/tmp/a', '.env', 'src/.env.local', 'keys/private.key', 'accounts.sqlite-wal', 'node_modules/a.js']) assert.equal(safePath(path), false, path);
  assert.throws(() => validateFiles([{ path: 'a.js', content: 'x'.repeat(205000) }]), /200 KiB|Too big/);
  assert.throws(() => validateFiles([{ path: 'a.js', content: '' }, { path: 'a.js', content: '' }]), /Duplicate/);
  assert.throws(() => validateFiles(Array.from({ length: 501 }, (_, i) => ({ path: `${i}.js`, content: '' }))));
  assert.equal(inspectSources([{ path: 'package.json', content: '{"dependencies":{"next":"16"}}' }]).supported, false);
  assert.equal(inspectSources([{ path: 'frontend/index.html', content: '<h1>Hi</h1>' }], 'frontend').supported, true);
});
test('manifest assets and client routes are not reported as missing', () => {
  const result = analyzeSources({ scanId: 'paths', files: [{ path: 'index.html', content: '<html lang="en"><img src="photo.png" alt="Photo"><a href="/products">Products</a></html>' }, { path: 'photo.png', content: null }] });
  assert.equal(result.bugs.length, 0);
});
test('window-backed property suggestions stay unverified and avoid invalid assignment patches', () => {
  const file = { path: 'booking.js', content: 'const booking = window.__BOOKING__;\nconst total = booking.total;\nbooking.total = 4;\n' };
  const result = analyzeSources({ scanId: 'booking', files: [file] });
  assert.equal(result.patches.length, 1);
  assert.match(result.patches[0].diff, /booking\?\.total/);
  assert.match(result.patches[0].reason, /unavailable/);
  assert.match(result.patches[0].patchedCode, /booking.total = 4/);
  assert.equal(result.patches[0].status, 'needs-review');
});
