import test from 'node:test';
import assert from 'node:assert/strict';
import { findingGuidance } from './finding-guidance.mjs';

test('remediation uses the actual patch and distinguishes AI from rules', () => {
  const finding = { type: 'uncaught-exception', fixSuggestion: 'Other advice' };
  assert.deepEqual(findingGuidance(finding, { explanation: 'Guard booking before reading total.', method: 'llm' }), { text: 'Guard booking before reading total.', label: 'AI-PROPOSED CHANGE' });
  assert.equal(findingGuidance(finding, { explanation: 'Add a label.', method: 'rule' }).label, 'PATCH GUIDANCE');
});
test('missing patches use saved recommendations or honest general guidance', () => {
  assert.equal(findingGuidance({ fixSuggestion: 'Initialize the value.', fixSuggestionMethod: 'llm' }).label, 'AI SUGGESTION');
  const advice = findingGuidance({ type: 'broken-image', title: 'Missing image' });
  assert.equal(advice.label, 'GENERAL GUIDANCE');
  assert.match(advice.text, /referenced path/);
  assert.equal(findingGuidance({ type: 'unknown' }).label, 'GENERAL GUIDANCE');
});
