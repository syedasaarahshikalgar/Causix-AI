// End-to-end test: runs the seeded sample app through the whole LangGraph pipeline
// (Explorer -> Localizer -> Patcher -> Verifier) using a throwaway git repo.
// Needs no API keys: with no LLM configured the Patcher uses its deterministic rules.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "causix-test-"));

// Config reads env at import time, so set everything before importing the backend.
process.env.DATA_DIR = path.join(tmp, "data");
process.env.WORK_DIR = path.join(tmp, "work");
process.env.ALLOW_LOCAL_REPOS = "true";
process.env.VERIFY_MODE = "static";
process.env.LLM_PROVIDERS = process.env.LLM_PROVIDERS ?? "mock";
process.env.RATE_LIMIT_RPM = "6000";
delete process.env.MONGODB_URI;

// 1. A git repo containing the sample app.
const repo = path.join(tmp, "sample-repo");
fs.cpSync(path.join(here, "../test/sample-app"), repo, { recursive: true });
const g = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: repo, stdio: "ignore" });
g("init", "-q", "-b", "main");
g("add", ".");
g("commit", "-q", "-m", "initial");

// 2. The sample app, running (this is the "live URL").
const PORT = 5066;
const server = spawn("node", [path.join(here, "../test/sample-app/server.js"), String(PORT)], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 1200));

const storeMod = await import("../src/store.js");
const { startScan } = await import("../src/graph/pipeline.js");
const { bus } = await import("../src/events.js");

await storeMod.initStore();
const store = storeMod.store; // live binding: read only after initStore()
bus.on("agent", (e) => console.log(`  [${e.agent.padEnd(12)}] ${e.message}`));

let exitCode = 0;
try {
  const scan = await startScan({ repoUrl: `file://${repo}`, liveUrl: `http://localhost:${PORT}/`, maxPages: 10 }, { uid: "test" });
  const deadline = Date.now() + 240000;
  let done;
  while (Date.now() < deadline) {
    done = await store.get("scans", scan.id);
    if (["completed", "failed", "cancelled"].includes(done.status)) break;
    await new Promise((r) => setTimeout(r, 500));
  }

  const bugs = await store.find("bugs", { scanId: scan.id });
  const patches = await store.find("patches", { scanId: scan.id });
  console.log(`\nScan #${done.number}: ${done.status} · ${bugs.length} bugs · ${patches.length} patches`);
  for (const p of patches) console.log(`  ${p.bugKey} ${p.status.padEnd(12)} ${p.file}  (${p.attempts.length} attempt${p.attempts.length === 1 ? "" : "s"})`);

  assert.equal(done.status, "completed", `scan should complete (error: ${done.error})`);
  assert.ok(bugs.length >= 8, "Explorer should find the seeded bugs");
  const crash = bugs.find((b) => b.type === "uncaught-exception");
  assert.ok(crash?.location?.file?.endsWith("src/cart.js"), "Localizer should map the crash to src/cart.js");
  const fix = patches.find((p) => p.bugId === crash.id);
  assert.equal(fix?.status, "verified", "Patcher + Verifier should produce a verified fix for the crash");
  assert.match(fix.diff, /cart\?\.total/, "the diff should add optional chaining");
  assert.equal((await store.get("bugs", crash.id)).status, "verified");
  assert.ok(done.stages.every((s) => s.status === "done"), "all four pipeline stages should be done");

  // Second scan: the Regression view should see the crash as resolved? (repo unchanged, so it is recurring)
  const second = await startScan({ repoUrl: `file://${repo}`, liveUrl: `http://localhost:${PORT}/`, maxPages: 10 }, { uid: "test" });
  let done2;
  while (Date.now() < deadline) {
    done2 = await store.get("scans", second.id);
    if (["completed", "failed"].includes(done2.status)) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  assert.equal(done2.status, "completed");
  assert.ok(done2.regression && done2.regression.recurring.length > 0, "second scan should report recurring bugs");
  console.log(`Regression: ${done2.regression.new.length} new · ${done2.regression.resolved.length} resolved · ${done2.regression.recurring.length} recurring`);

  console.log("\nPASS: full pipeline works end to end");
} catch (err) {
  console.error("\nFAIL:", err.message);
  exitCode = 1;
} finally {
  server.kill();
  fs.rmSync(tmp, { recursive: true, force: true });
  setTimeout(() => process.exit(exitCode), 200);
}
