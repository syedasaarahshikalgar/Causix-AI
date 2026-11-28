export const DEFAULT_GEMINI_MODEL = 'gemini-flash-lite-latest';

export function geminiGenerationConfig(model, { json = false, maxOutputTokens = 2048 } = {}) {
  return {
    temperature: 0.2,
    maxOutputTokens,
    ...(/^gemini-3[.-]/.test(model) || model === DEFAULT_GEMINI_MODEL ? { thinkingConfig: { thinkingLevel: 'MINIMAL' } } : {}),
    ...(json ? { responseMimeType: 'application/json' } : {}),
  };
}
