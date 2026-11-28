import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { explainFindings } from '../../agents/localizer.js';

test('local explanations batch three findings with bounded source and separate issue/fix', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'causix-ai-batch-'));
  try {
    fs.writeFileSync(path.join(dir, 'main.js'), 'x'.repeat(5000));
    const findings = Array.from({ length: 6 }, (_, i) => ({ id: `b${i}`, title: 'Undefined total', severity: i === 5 ? 'critical' : 'low', location: { file: 'main.js', line: 1 }, rootCause: 'Rule fallback', explanationMethod: 'rule' }));
    let calls = 0;
    const count = await explainFindings(findings, dir, undefined, async request => {
      calls++;
      assert.equal(request.json, true);
      assert.equal(request.maxOutputTokens, 1536);
      const batch = JSON.parse(request.prompt).findings;
      assert.equal(batch.length, 3);
      assert.equal(batch[0].id, 'b5');
      assert.ok(batch.every(b => b.code.length <= 1000));
      return { provider: 'gemini', model: 'test', text: JSON.stringify({ findings: batch.map(b => ({ id: b.id, issue: 'The total is undefined.', fix: 'Initialize the total before reading it.' })) }) };
    });
    assert.equal(calls, 1); assert.equal(count, 3);
    assert.equal(findings[5].explanationMethod, 'llm');
    assert.match(findings[5].fixSuggestion, /Initialize/);
    assert.equal(findings[4].rootCause, 'Rule fallback');
    const before = JSON.stringify(findings);
    assert.equal(await explainFindings(findings, dir, undefined, async () => ({ text: JSON.stringify({ findings: [{ id: 'foreign', issue: 'Bad', fix: 'Bad' }] }) })), 0);
    assert.equal(JSON.stringify(findings), before);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
