import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runAudit } from "../src/agents/localizer.js";

const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), "causix-audit-test-"));
try {
  assert.deepEqual(await runAudit(repoDir), {
    vulnerabilities: [],
    message: "npm audit skipped: package-lock.json is missing.",
    level: "info",
  });
  console.log("PASS: missing lockfile is reported instead of looking like a clean audit");
} finally {
  fs.rmSync(repoDir, { recursive: true, force: true });
}
