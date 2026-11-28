// Prefer the saved proposed change. General guidance is explicitly identified
// when this finding has no patch or model-generated recommendation.
export function findingGuidance(finding, patch) {
  if (patch?.explanation?.trim()) return {
    text: patch.explanation.trim(),
    label: patch.method === 'llm' ? 'AI-PROPOSED CHANGE' : 'PATCH GUIDANCE',
  };
  if (finding.fixSuggestion?.trim()) return {
    text: finding.fixSuggestion.trim(),
    label: finding.fixSuggestionMethod === 'llm' ? 'AI SUGGESTION' : 'SAVED RECOMMENDATION',
  };
  const title = finding.title || '';
  let text;
  switch (finding.type) {
    case 'uncaught-exception':
      text = 'Check the failing value at the source location. Initialize missing data or guard the property access before using it, then rerun the failing page to confirm the intended behavior.';
      break;
    case 'broken-image':
    case 'broken-link':
      text = 'Check the referenced path against the project files and routes. Correct the reference or provide the missing asset or page, then rerun the check.';
      break;
    case 'accessibility':
      text = /alt/i.test(title) ? 'Add meaningful alternative text for an informative image, or an empty alt attribute only when it is decorative. Rerun the accessibility check.'
        : /lang/i.test(title) ? 'Set the document language to match its actual content, then rerun the accessibility check.'
        : 'Give the affected control a meaningful accessible name using visible label text or an appropriate accessibility attribute. Rerun the accessibility check.';
      break;
    case 'failed-request':
      text = 'Inspect the request URL and response status. Correct the URL or provide the required endpoint, then confirm that the page handles unsuccessful responses.';
      break;
    case 'static-eslint':
      text = 'Review the reported lint rule at the indicated file and line. Make the smallest change that addresses the rule, then rerun source analysis.';
      break;
    default:
      text = 'Review the source location and captured evidence, make a targeted change, then rerun the relevant check. There is no generated fix for this finding yet.';
  }
  return { text, label: 'GENERAL GUIDANCE' };
}
