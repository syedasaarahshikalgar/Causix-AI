import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { createRequire } from "node:module";
import express from "express";

const temporary = fs.mkdtempSync(
  path.join(os.tmpdir(), "causix-local-integration-"),
);
process.env.DATA_DIR = path.join(temporary, "data");
process.env.WORK_DIR = path.join(temporary, "work");
process.env.LLM_PROVIDERS = "mock";
process.env.RATE_LIMIT_RPM = "600";
const { attachLocalRuntime } =
  await import("../../backend/src/local/runtime.js");
const { bus } = await import("../../backend/src/events.js");
const { store } = await import("../../backend/src/store.js");
const { io } = createRequire(
  new URL("../../backend/package.json", import.meta.url),
)("socket.io-client");
const app = express(),
  server = http.createServer(app);
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const runtime = await attachLocalRuntime(app, server);
const url = `http://127.0.0.1:${server.address().port}`;
let sessionCookie = "";
async function request(route, body, extra = {}) {
  const response = await fetch(url + "/api" + route, {
    ...(body !== undefined
      ? {
          method: "POST",
          headers:
            body instanceof FormData
              ? {}
              : { "Content-Type": "application/json" },
          body: body instanceof FormData ? body : JSON.stringify(body),
        }
      : {}),
    ...extra,
    headers: {
      ...(body !== undefined && !(body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : {}),
      ...(sessionCookie ? { Cookie: sessionCookie } : {}),
      ...extra.headers,
    },
  });
  if (response.headers.get("set-cookie"))
    sessionCookie = response.headers.get("set-cookie").split(";")[0];
  const data = await response.json();
  return { status: response.status, body: data };
}
async function wait(id) {
  const deadline = Date.now() + 300000;
  while (Date.now() < deadline) {
    const result = await request(`/scans/${id}`);
    if (!["running", "queued"].includes(result.body.status)) return result.body;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error("Integration scan did not finish in time.");
}
let socket;
bus.on("agent", (e) => console.log(`[${e.agent}] ${e.message}`));
try {
  assert.equal((await request("/scans")).status, 401);
  const account = await request("/auth/signup", {
    name: "Integration Student",
    email: "integration@example.test",
    password: "Test-only integration password",
    confirmPassword: "Test-only integration password",
  });
  assert.equal(account.status, 201);
  const health = await request("/runtime/status");
  assert.equal(health.body.ready, true, JSON.stringify(health.body.checks));
  assert.equal(
    (
      await request(
        "/projects/preflight",
        { source: { kind: "sample" } },
        {
          headers: {
            "Content-Type": "application/json",
            Origin: "https://other.test",
          },
        },
      )
    ).status,
    403,
  );
  socket = io(url, { extraHeaders: { Origin: url, Cookie: sessionCookie } });
  const signals = [];
  socket.on("agent", (e) => signals.push(e));
  await new Promise((resolve, reject) => {
    socket.once("connect", resolve);
    socket.once("connect_error", reject);
  });
  const project = (
    await request("/projects/preflight", { source: { kind: "sample" } })
  ).body;
  assert.equal(project.supported, true);
  assert.equal(project.adapter, "static");
  const inspectOnly = await request("/scans", {
    projectId: project.id,
    maxPatches: 0,
  });
  assert.equal(inspectOnly.status, 202);
  assert.equal(
    (await request("/scans", { projectId: project.id })).status,
    409,
  );
  const detected = await wait(inspectOnly.body.id);
  assert.equal(detected.status, "completed", detected.error);
  assert.ok(detected.counts.total >= 8);
  assert.equal(detected.counts.verified, 0);
  console.log(
    "PASS milestone 1: real UI/API detection and localization, with no patch generation.",
  );
  const run = (
    await request("/scans", { projectId: project.id, maxPatches: 3 })
  ).body;
  const completed = await wait(run.id);
  assert.equal(completed.status, "completed", completed.error);
  const findings = (await request(`/bugs?scanId=${run.id}`)).body.bugs;
  const patches = (await request(`/patches?scanId=${run.id}`)).body.patches;
  assert.equal(patches.filter((p) => p.status === "verified").length, 3);
  assert.ok(
    patches.every(
      (p) => p.attempts.length <= 3 && p.attempts[0].baselineReproduced,
    ),
  );
  assert.ok(
    signals.some((e) => e.agent === "explorer") &&
      signals.some((e) => e.agent === "verifier"),
  );
  const screenshot = findings.find((b) => b.screenshot)?.screenshot;
  assert.ok(screenshot);
  assert.equal(
    (await fetch(url + screenshot, { headers: { Cookie: sessionCookie } }))
      .status,
    200,
  );
  assert.equal(
    (
      await fetch(url + `/api/scans/${run.id}/report?format=html`, {
        headers: { Cookie: sessionCookie },
      })
    ).status,
    200,
  );
  const report = (await request(`/scans/${run.id}/report`)).body;
  assert.equal(report.patches.length, 3);
  assert.ok(report.events.length > 10);
  const cartPatch = patches.find((p) => p.file === "src/cart.js");
  assert.ok(cartPatch);
  assert.match(
    fs.readFileSync("tests/fixtures/storefront/src/cart.js", "utf8"),
    /cart\.total/,
  );
  console.log(
    "PASS milestones 2–3: isolated Docker previews, source locations, branches, diffs, baseline reproduction and verified fixes.",
  );
  const follow = await request(`/patches/${cartPatch.id}/test-fixed`, {});
  assert.equal(follow.status, 202, follow.body.error);
  const fixed = await wait(follow.body.id);
  assert.equal(fixed.status, "completed", fixed.error);
  assert.ok(
    fixed.regression.resolved.some(
      (b) => b.type === "uncaught-exception" && b.page === "/cart.html",
    ),
  );
  assert.ok(fixed.regression.recurring.length > 0);
  console.log(
    "PASS milestone 4: test fixed branch and compare new/resolved/recurring findings.",
  );
  const folder = new FormData();
  folder.set("name", "Imported portfolio");
  folder.append(
    "files",
    new Blob([
      '<!doctype html><html lang="en"><head><title>Portfolio</title></head><body><h1>Portfolio</h1></body></html>',
    ]),
    "index.html",
  );
  folder.append("files", new Blob(["should-not-be-imported"]), ".env.local");
  const imported = await request("/projects/import", folder);
  assert.equal(imported.status, 201);
  assert.equal(imported.body.fileCount, 1);
  assert.equal(imported.body.supported, true);
  const traversal = new FormData();
  traversal.append("files", new Blob(["bad"]), "../outside.html");
  assert.equal((await request("/projects/import", traversal)).status, 400);
  if (process.env.CAUSIX_NETWORK_TESTS === "true") {
    const remote = await request("/projects/preflight", {
      source: {
        kind: "github",
        repoUrl: "https://github.com/mdn/beginner-html-site-styled",
      },
    });
    assert.equal(remote.status, 200, remote.body.error);
    assert.equal(remote.body.supported, true);
    console.log("PASS: live public GitHub import and preflight.");
  }
  const cancelled = (await request("/scans", { projectId: project.id })).body;
  const { docker } = await import("../../infrastructure/docker/sandbox.js");
  const deadline = Date.now() + 30000;
  let containers = "";
  while (Date.now() < deadline) {
    containers = await docker([
      "ps",
      "-q",
      "--filter",
      `label=causix.scan=${cancelled.id}`,
    ]);
    if (containers) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(
    containers,
    "Cancellation test must reach a running Docker sandbox.",
  );
  const [container] = JSON.parse(
    await docker(["inspect", containers.split("\n")[0]]),
  );
  assert.equal(container.HostConfig.ReadonlyRootfs, true);
  assert.equal(container.HostConfig.Memory, 1024 ** 3);
  assert.equal(container.Config.User, "1000:1000");
  assert.equal(
    container.HostConfig.PortBindings["3000/tcp"][0].HostIp,
    "127.0.0.1",
  );
  await request(`/scans/${cancelled.id}/cancel`, {});
  assert.equal((await wait(cancelled.id)).status, "cancelled");
  assert.equal(
    await docker([
      "ps",
      "-aq",
      "--filter",
      `label=causix.scan=${cancelled.id}`,
    ]),
    "",
  );
  // A fake local Ollama endpoint makes retries deterministic and needs no AI key.
  const { config } = await import("../../backend/src/config.js");
  const previousAi = { providers: config.llmProviders, url: config.ollamaUrl };
  let malformed = false;
  const fakeModel = http.createServer((req, res) => {
    req.resume();
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        response: JSON.stringify(
          malformed
            ? { search: 123 }
            : {
                search: "cart.total",
                replace: "cart.total /* reviewed */",
                explanation: "A deliberately ineffective test patch.",
              },
        ),
      }),
    );
  });
  await new Promise((resolve) => fakeModel.listen(0, "127.0.0.1", resolve));
  config.llmProviders = ["ollama"];
  config.ollamaUrl = `http://127.0.0.1:${fakeModel.address().port}`;
  try {
    const retryFolder = new FormData();
    retryFolder.set("name", "Retry bounds fixture");
    retryFolder.append(
      "files",
      new Blob([
        '<!doctype html><html lang="en"><head><title>Retry fixture</title></head><body><h1>Retry</h1><script src="main.js"></script></body></html>',
      ]),
      "index.html",
    );
    retryFolder.append(
      "files",
      new Blob([
        'const cart = window.__CART__;\nconst total = cart.total;\nthrow new Error("New fallback failure");\n',
      ]),
      "main.js",
    );
    const retryProject = (await request("/projects/import", retryFolder)).body;
    const retryRun = (
      await request("/scans", {
        projectId: retryProject.id,
        maxPatches: 1,
        maxAttempts: 3,
        allowAi: true,
      })
    ).body;
    assert.equal((await wait(retryRun.id)).status, "completed");
    const retryPatch = (await request(`/patches?scanId=${retryRun.id}`)).body
      .patches[0];
    assert.equal(retryPatch.status, "failed");
    assert.equal(retryPatch.attempts.length, 3);
    assert.match(retryPatch.attempts[0].reason, /new JavaScript error/);
    assert.ok(
      retryPatch.attempts.every(
        (a) => a.passed === false && a.baselineReproduced,
      ),
    );
    const retryBug = (
      await request(`/bugs?scanId=${retryRun.id}`)
    ).body.bugs.find((b) => b.id === retryPatch.bugId);
    const savedRun = await (
      await import("../../backend/src/store.js")
    ).store.get("scans", retryRun.id);
    malformed = true;
    const { patch } = await import("../../agents/patcher.js");
    assert.equal(
      await patch({
        scanId: retryRun.id,
        repoDir: savedRun.repoDir,
        bug: retryBug,
        attempt: 2,
        allowAi: true,
      }),
      null,
    );
    const { verifyLocal } = await import("../../agents/verifier.js");
    const verdict = await verifyLocal({
      scanId: retryRun.id,
      bug: { ...retryBug, fingerprint: "not-observed" },
      attempt: 1,
      patchedDir: savedRun.repoDir,
      baselineDir: savedRun.baselineDir,
      adapter: "static",
    });
    assert.equal(verdict.outcome, "inconclusive");
    assert.equal(verdict.baselineReproduced, false);
    console.log(
      "PASS: new-error rejection, three-attempt exhaustion, malformed model response and inconclusive baseline.",
    );
  } finally {
    config.llmProviders = previousAi.providers;
    config.ollamaUrl = previousAi.url;
    fakeModel.closeAllConnections();
    await new Promise((resolve) => fakeModel.close(resolve));
  }
  const { store: liveStore } = await import("../../backend/src/store.js");
  await liveStore.insert("scans", {
    id: "interrupted-test",
    status: "running",
    local: true,
    stages: [],
    startedAt: new Date().toISOString(),
  });
  const { recoverInterrupted } =
    await import("../../orchestration/pipeline.js");
  await recoverInterrupted();
  assert.equal(
    (await liveStore.get("scans", "interrupted-test")).status,
    "interrupted",
  );
  liveStore.flush();
  assert.ok(
    fs.statSync(path.join(temporary, "data/events", `${run.id}.jsonl`)).size >
      0,
  );
  assert.ok(
    JSON.parse(
      fs.readFileSync(path.join(temporary, "data/db.json"), "utf8"),
    ).scans.some((s) => s.id === run.id),
  );
  console.log(
    "PASS: folder import, traversal rejection, cancellation, restart recovery and persisted reports/events.",
  );
} finally {
  socket?.close();
  await runtime.close();
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(temporary, { recursive: true, force: true });
}
