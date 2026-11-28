import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "causix-vite-test-"));
try {
  const project = path.resolve("tests/fixtures/vite-app");
  const original = fs.readFileSync(path.join(project, "src/main.js"), "utf8");
  const output = path.join(temporary, "report");
  const result = await promisify(execFile)("node", ["worker/scan.mjs"], {
    env: {
      ...process.env,
      SCAN_REPOSITORY: "local/vite-fixture",
      SCAN_LOCAL_DIR: project,
      SCAN_ADAPTER: "vite",
      SCAN_MAX_PAGES: "1",
      SCAN_MAX_PATCHES: "1",
      CAUSIX_REPORT_DIR: output,
    },
    timeout: 600000,
    maxBuffer: 4 * 1024 * 1024,
  });
  console.log(result.stdout);
  const report = JSON.parse(
    fs.readFileSync(path.join(output, "report.json"), "utf8"),
  );
  assert.equal(report.status, "completed", report.error);
  const crash = report.bugs.find((b) => b.type === "uncaught-exception");
  assert.equal(crash?.location?.file, "src/main.js");
  assert.equal(crash?.location?.method, "sourcemap");
  assert.ok(report.bugs.some((b) => b.accessibilityRule === "button-name"));
  assert.ok(
    report.patches.some(
      (p) =>
        p.bugId === crash.id &&
        p.status === "verified" &&
        p.attempts[0].baselineReproduced,
    ),
  );
  assert.equal(
    fs.readFileSync(path.join(project, "src/main.js"), "utf8"),
    original,
  );
  console.log(
    "PASS: Docker-only npm install/build, Vite sourcemaps, baseline reproduction, rebuilt patch verification, and original-source preservation.",
  );
} finally {
  fs.rmSync(temporary, { recursive: true, force: true });
}
