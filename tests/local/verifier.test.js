import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { verifyLocal } from "../../agents/verifier.js";
import { lintFindings, listFiles } from "../../agents/localizer.js";

test("verification requires baseline reproduction and rejects persistent or new lint failures", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "causix-verdict-"));
  const baselineDir = path.join(root, "before"),
    patchedDir = path.join(root, "after");
  fs.mkdirSync(baselineDir);
  fs.mkdirSync(patchedDir);
  const write = (dir, code) =>
    fs.writeFileSync(path.join(dir, "main.js"), code);
  try {
    write(baselineDir, "debugger;\n");
    const finding = (
      await lintFindings(baselineDir, listFiles(baselineDir))
    ).find((f) => f.rule === "no-debugger");
    assert.ok(finding);
    const bug = {
      key: "TEST",
      source: "static",
      title: `ESLint ${finding.rule}: ${finding.message}`,
      location: { file: "main.js" },
    };
    const check = () =>
      verifyLocal({
        scanId: "verification-unit",
        bug,
        attempt: 1,
        baselineDir,
        patchedDir,
      });
    write(patchedDir, "debugger;\n");
    assert.equal((await check()).outcome, "failed");
    write(patchedDir, 'eval("1 + 1");\n');
    const regression = await check();
    assert.equal(regression.passed, false);
    assert.match(regression.reason, /new lint/);
    write(patchedDir, "const answer = 42;\n");
    const fixed = await check();
    assert.equal(fixed.passed, true);
    assert.equal(fixed.baselineReproduced, true);
    write(baselineDir, "const answer = 42;\n");
    const absent = await check();
    assert.equal(absent.outcome, "inconclusive");
    assert.equal(absent.baselineReproduced, false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
