import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const output = fs.mkdtempSync(path.join(os.tmpdir(), "causix-worker-test-"));
try {
  const result = await promisify(execFile)("node", ["worker/scan.mjs"], {
    env: {
      ...process.env,
      SCAN_REPOSITORY: "sample",
      SCAN_ADAPTER: "static",
      SCAN_MAX_PAGES: "5",
      CAUSIX_REPORT_DIR: output,
    },
    timeout: 240000,
    maxBuffer: 2 * 1024 * 1024,
  });
  console.log(result.stdout);
  const report = JSON.parse(
    fs.readFileSync(path.join(output, "report.json"), "utf8"),
  );
  assert.equal(report.version, 1);
  assert.equal(report.status, "completed", report.error);
  assert.ok(
    report.bugs.length >= 9,
    "Seeded runtime and static findings must be detected.",
  );
  assert.ok(
    report.counts.verified >= 3,
    "Cart, alt text and accessible label fixes must verify.",
  );
  assert.ok(
    report.patches.some(
      (p) => p.file === "src/cart.js" && p.status === "verified",
    ),
  );
  assert.ok(report.patches.every((p) => p.diff && p.reason));
  assert.ok(report.stages.every((s) => s.status === "done"));
  assert.ok(report.pages.length <= 5);
  assert.ok(
    !report.pages.includes("/admin/panel.html"),
    "robots.txt exclusions must be respected.",
  );
  assert.ok(Buffer.byteLength(JSON.stringify(report)) < 4 * 1024 * 1024);
  console.log(
    `PASS: cloud worker detected ${report.bugs.length} findings and verified ${report.counts.verified} independent patches.`,
  );
  // A browser fixture proves that axe adds checks beyond the original DOM rules.
  process.env.DATA_DIR = path.join(output, "data");
  process.env.VERIFY_MODE = "static";
  const site = path.join(output, "axe-site");
  fs.mkdirSync(site);
  fs.writeFileSync(
    path.join(site, "index.html"),
    '<!doctype html><html lang="en"><head><title>Axe fixture</title></head><body><button></button></body></html>',
  );
  const { startPreview } = await import("../backend/src/sandbox/preview.js");
  const { explore } = await import("../backend/src/agents/explorer.js");
  const preview = await startPreview({ dir: site });
  try {
    const findings = await explore({
      scanId: "axe-test",
      url: preview.url,
      maxPages: 1,
      quiet: true,
      accessibilityEngine: "axe",
    });
    assert.ok(
      findings.bugs.some((b) => b.accessibilityRule === "button-name"),
      "axe must detect an unnamed button.",
    );
    console.log(
      "PASS: axe-core detects accessibility defects beyond the basic DOM checks.",
    );
  } finally {
    await preview.stop();
  }
} finally {
  fs.rmSync(output, { recursive: true, force: true });
}
