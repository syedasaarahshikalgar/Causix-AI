// API smoke test: boots the real server.js and walks through every route family
// the frontend uses, plus the Socket.io live feed. No API keys needed.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { io } from "socket.io-client";

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "causix-api-"));
const API_PORT = 4055;
const APP_PORT = 5067;
const base = `http://localhost:${API_PORT}`;

const repo = path.join(tmp, "sample-repo");
fs.cpSync(path.join(here, "../test/sample-app"), repo, { recursive: true });
const g = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: repo, stdio: "ignore" });
g("init", "-q", "-b", "main");
g("add", ".");
g("commit", "-q", "-m", "initial");

const children = [
  spawn("node", [path.join(here, "../test/sample-app/server.js"), String(APP_PORT)], { stdio: "ignore" }),
  spawn("node", [path.join(here, "../src/server.js")], {
    stdio: ["ignore", "ignore", "inherit"],
    env: { ...process.env, PORT: String(API_PORT), DATA_DIR: path.join(tmp, "data"), WORK_DIR: path.join(tmp, "work"), ALLOW_LOCAL_REPOS: "true", VERIFY_MODE: "static", LLM_PROVIDERS: "mock", RATE_LIMIT_RPM: "6000", MONGODB_URI: "", AUTH_PROVIDER: "demo", FIREBASE_PROJECT_ID: "", GEMINI_API_KEY: "", GROQ_API_KEY: "" },
  }),
];

const api = async (method, url, body) => {
  const res = await fetch(base + url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const type = res.headers.get("content-type") ?? "";
  return { status: res.status, body: type.includes("json") ? await res.json() : await res.text(), headers: res.headers };
};
const step = (name) => console.log(`  ✓ ${name}`);

let exit = 0;
try {
  for (let i = 0; i < 40; i++) {
    try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* booting */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  const health = await api("GET", "/api/health");
  assert.equal(health.body.ok, true);
  step("health");

  // Live feed
  const events = [];
  const stagesSeen = [];
  const socket = io(base);
  socket.on("agent", (e) => events.push(e));
  socket.on("pipeline", (p) => stagesSeen.push(p));
  await new Promise((r) => socket.on("connect", r));
  step("socket.io connected");

  // Validation + guardrails on scan targets
  assert.equal((await api("POST", "/api/scans", { repoUrl: "not-a-url" })).status, 400);
  assert.equal((await api("POST", "/api/scans", { repoUrl: "https://evil.example.com/x/y" })).status, 400);
  assert.equal((await api("POST", "/api/scans", { repoUrl: `file://${repo}`, liveUrl: "http://169.254.169.254/" })).status, 400);
  step("scan input validation rejects bad repo/live URLs");

  // Empty states before any scan
  assert.deepEqual((await api("GET", "/api/bugs")).body.bugs, []);
  assert.equal((await api("GET", "/api/dashboard")).body.scanCount, 0);
  step("empty states");

  const started = await api("POST", "/api/scans", { repoUrl: `file://${repo}`, liveUrl: `http://localhost:${APP_PORT}/`, maxPages: 10 });
  assert.equal(started.status, 202);
  const scanId = started.body.id;
  let scan;
  for (let i = 0; i < 480; i++) {
    scan = (await api("GET", `/api/scans/${scanId}`)).body;
    if (["completed", "failed"].includes(scan.status)) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  assert.equal(scan.status, "completed", scan.error);
  assert.ok(!("repoDir" in scan), "server paths must not leak to the client");
  step("scan ran to completion");

  assert.ok(events.some((e) => e.agent === "explorer") && events.some((e) => e.agent === "verifier"), "socket should stream agent events");
  assert.ok(stagesSeen.some((p) => p.stages.some((s) => s.status === "running")), "socket should stream pipeline stage changes");
  const replay = (await api("GET", `/api/scans/${scanId}/events`)).body;
  assert.ok(replay.length > 10, "event history replay");
  step("live feed + replay");

  const dash = (await api("GET", "/api/dashboard")).body;
  assert.equal(dash.counts.total, 9);
  assert.equal(dash.counts.verified, 3);
  assert.ok(dash.activity.length > 0 && dash.trend.length === 1);
  step("dashboard stats");

  const list = (await api("GET", "/api/bugs")).body.bugs;
  assert.equal(list.length, 9);
  assert.equal(list[0].severity, "critical");
  assert.equal((await api("GET", "/api/bugs?severity=critical")).body.bugs.length, 1);
  assert.equal((await api("GET", "/api/bugs?q=cart.js")).body.bugs.length, 1);
  assert.equal((await api("GET", "/api/bugs?source=static")).body.bugs.length, 3);
  assert.equal((await api("GET", "/api/bugs?status=verified")).body.bugs.length, 3);
  step("error explorer filters + search");

  const crash = list.find((b) => b.type === "uncaught-exception");
  const detail = (await api("GET", `/api/bugs/${crash.id}`)).body;
  assert.equal(detail.patch.status, "verified");
  assert.match(detail.patch.diff, /cart\?\.total/);
  assert.ok(detail.bug.screenshot.startsWith("/screenshots/"));
  assert.equal((await fetch(base + detail.bug.screenshot)).status, 200);
  step("bug detail + screenshot");

  const report = await api("GET", `/api/bugs/${crash.id}/report`);
  assert.match(report.body, /<h1>BUG-\d+/);
  assert.match(report.headers.get("content-disposition"), /attachment/);
  assert.equal((await api("GET", `/api/bugs/${crash.id}/report?format=json`)).body.bug.id, crash.id);
  const diff = await api("GET", `/api/patches/${detail.patch.id}/diff`);
  assert.match(diff.body, /^---/m);
  step("report + diff downloads");

  const patches = (await api("GET", "/api/patches")).body.patches;
  assert.ok(patches.length >= 3);
  step("code fixer data");

  const ignored = await api("PATCH", `/api/bugs/${list.at(-1).id}`, { status: "ignored" });
  assert.equal(ignored.body.status, "ignored");
  assert.equal((await api("PATCH", `/api/bugs/${list.at(-1).id}`, { status: "bogus" })).status, 400);
  step("ignore a bug");

  // Manual "Send to Patcher" on a bug whose automatic fix was not possible: runs through the graph again
  const sent = await api("POST", `/api/bugs/${crash.id}/fix`);
  assert.equal(sent.status, 202);
  for (let i = 0; i < 120; i++) {
    // fixBug() resets the bug to "localized" before it answers 202, so waiting for "verified" cannot see the old result.
    const b = (await api("GET", `/api/bugs/${crash.id}`)).body;
    if (b.bug.status === "verified" && b.patch?.status === "verified") break;
    await new Promise((r) => setTimeout(r, 500));
  }
  assert.equal((await api("GET", `/api/patches/${detail.patch.id}`)).body.status, "verified");
  step("send to patcher (fix-only graph mode)");

  const reg = (await api("GET", "/api/regression")).body;
  assert.equal(reg.previous, null, "first scan has nothing to compare with");
  const hist = (await api("GET", "/api/history")).body;
  assert.equal(hist.length, 1);
  assert.ok(hist[0].durationMs > 0);
  step("regression + history");

  const set = (await api("GET", "/api/settings")).body;
  assert.equal(set.guardrails.respectRobots, true);
  assert.equal((await api("PUT", "/api/settings", { guardrails: { ...set.guardrails, maxRequestsPerMinute: 30, maxRetries: 2 } })).status, 200);
  assert.equal((await api("GET", "/api/settings")).body.guardrails.maxRetries, 2);
  assert.equal((await api("PUT", "/api/settings", { guardrails: { ...set.guardrails, maxRetries: 99 } })).status, 400);
  step("settings + guardrail validation");

  assert.equal((await api("GET", "/api/github/status")).body.connected, false);
  const routes = (await api("GET", "/api/github/routes")).body.routes;
  assert.ok(routes.find((r) => r.route === "/cart.html" && r.file === "public/cart.html"));
  const trig = await api("PUT", "/api/github/triggers", { repoUrl: "", liveUrl: "", scanOnPush: false, scanOnPr: true, draftPrs: true });
  assert.equal((await api("GET", "/api/github/triggers")).body.scanOnPush, false);
  assert.equal(trig.status, 200);
  assert.equal((await api("POST", "/api/github/webhook", {})).status, 401, "webhook without a signature is rejected");
  step("github panel: status, route mapping, triggers, webhook auth");

  const c1 = (await api("POST", "/api/chat", { message: "how many critical bugs are there?" })).body;
  assert.match(c1.reply, /1 critical bug/);
  const c2 = (await api("POST", "/api/chat", { message: `tell me about ${crash.key}` })).body;
  assert.match(c2.reply, /verified/);
  const c3 = (await api("POST", "/api/chat", { message: "explain", snippet: "const a = b.c;" })).body;
  assert.equal(c3.mode, "snippet");
  step("chatbot (answers from stored scan data, snippet mode)");

  socket.close();
  console.log("\nPASS: API + realtime feed work end to end");
} catch (err) {
  console.error("\nFAIL:", err.message);
  exit = 1;
} finally {
  children.forEach((c) => c.kill());
  setTimeout(() => { fs.rmSync(tmp, { recursive: true, force: true }); process.exit(exit); }, 400);
}
