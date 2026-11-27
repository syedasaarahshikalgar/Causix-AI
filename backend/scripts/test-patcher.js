import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runInNewContext } from "node:vm";
import { lintFindings } from "../src/agents/localizer.js";
import { patch } from "../src/agents/patcher.js";

const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), "causix-patcher-test-"));
const file = "calculator.js";
const source = [
  'const display = document.getElementById("display");',
  "function appendValue(value) { display.value += value; }",
  'function clearDisplay() { display.value = ""; }',
  "function calculate() {",
  '  if (display.value === "") return;',
  "  try {",
  "    const result = eval(display.value);",
  "    display.value = result;",
  "  } catch (error) {",
  '    display.value = "Error";',
  "  }",
  "}",
  'document.addEventListener("keydown", () => {});',
].join("\n");

try {
  fs.writeFileSync(path.join(repoDir, file), source);
  const result = await patch({
    scanId: "patcher-test",
    repoDir,
    attempt: 1,
    bug: {
      type: "static-eslint",
      title: "ESLint no-eval: eval can be harmful.",
      description: "calculator.js:7 eval can be harmful. (no-eval)",
      location: { file, line: 7, method: "static-analysis", confidence: "high" },
    },
  });

  assert.equal(result?.patch.method, "rule");
  assert.doesNotMatch(result.newContent, /\beval\s*\(/);
  assert.match(result.newContent, /evaluateArithmetic\(display\.value\)/);
  fs.writeFileSync(path.join(repoDir, file), result.newContent);
  assert.equal((await lintFindings(repoDir, [file])).some((finding) => finding.rule === "no-eval"), false);

  const display = { value: "2 + 3 * (4 - 1)" };
  const context = { document: { getElementById: () => display, addEventListener() {} } };
  runInNewContext(result.newContent, context);
  context.calculate();
  assert.equal(display.value, 11);

  display.value = "globalThis.compromised = true";
  context.calculate();
  assert.equal(display.value, "Error");
  assert.equal(context.compromised, undefined);
  console.log("PASS: calculator no-eval patch preserves arithmetic and rejects code input");
} finally {
  fs.rmSync(repoDir, { recursive: true, force: true });
}
