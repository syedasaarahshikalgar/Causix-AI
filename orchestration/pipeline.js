import fs from "node:fs";
import path from "node:path";
import { applyPatch } from "diff";
import { Annotation, StateGraph, START, END } from "@langchain/langgraph";
import { config } from "../backend/src/config.js";
import { store, newId, nextKey } from "../backend/src/store.js";
import { emitAgent, emitPipeline, bus } from "../backend/src/events.js";
import { git, headSha } from "../backend/src/lib/git.js";
import { withExecution } from "../backend/src/lib/execution.js";
import {
  inspectProject,
  sourceFiles,
  registerProject,
} from "../backend/src/local/projects.js";
import { readiness } from "../backend/src/local/readiness.js";
import {
  startSandbox,
  sandboxAudit,
  cleanupScanSandboxes,
  stopAllSandboxes,
} from "../infrastructure/docker/sandbox.js";
import { explore } from "../agents/explorer.js";
import { localize } from "../agents/localizer.js";
import { patch } from "../agents/patcher.js";
import { verifyLocal } from "../agents/verifier.js";
import { computeRegression } from "../agents/regression.js";
import {
  LocalScanRequestSchema,
  ScanRunSchema,
  BugSchema,
  LocalizedBugSchema,
  PatchSchema,
  VerificationResultSchema,
  RegressionResultSchema,
} from "../shared/schemas.js";
import * as legacy from "./legacy.js";

export const countBugs = legacy.countBugs;
export { bus };
const STAGES = ["explorer", "localizer", "patcher", "verifier"];
const contexts = new Map();
const failure = (status, message) =>
  Object.assign(new Error(message), { status });
const say = (id, agent, message, level = "info") =>
  emitAgent(id, agent, message, level);
const context = (id) => {
  const ctx = contexts.get(id);
  if (!ctx) throw new Error("Scan execution context is unavailable.");
  ctx.signal.throwIfAborted();
  return ctx;
};
const copySource = (from, to) => {
  fs.mkdirSync(to, { recursive: true });
  for (const file of sourceFiles(from).files) {
    const dest = path.join(to, file.path);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(from, file.path), dest);
  }
};
async function setStage(id, name, status, detail) {
  const scan = await store.get("scans", id);
  const stages = scan.stages.map((s) =>
    s.name === name ? { ...s, status, detail } : s,
  );
  emitPipeline(id, stages);
  await store.update("scans", id, { stages });
}
const value = (initial) =>
  Annotation({ reducer: (_, next) => next, default: () => initial });
const State = Annotation.Root({
  scanId: value(null),
  mode: value("scan"),
  queue: value([]),
  current: value(null),
  attempt: value(0),
  previousFailure: value(null),
  retry: value(false),
});

async function prepare(state) {
  const ctx = context(state.scanId),
    scan = await store.get("scans", state.scanId);
  say(
    scan.id,
    "orchestrator",
    `Preparing ${scan.projectName}. Original source files remain unchanged.`,
  );
  const project = await store.get("projects", scan.projectId);
  const analysis = inspectProject(project.sourceDir, scan.projectDirectory);
  if (!analysis.supported) throw new Error(analysis.reason);
  const repoDir = path.join(config.workDir, scan.id, "repo");
  const baselineDir = path.join(config.workDir, scan.id, "baseline");
  copySource(path.join(project.sourceDir, scan.projectDirectory), repoDir);
  await git(repoDir, "init", "-q", "-b", "main");
  await git(repoDir, "add", ".");
  await git(repoDir, "commit", "-q", "-m", "Causix source snapshot");
  const baseSha = await headSha(repoDir);
  copySource(repoDir, baselineDir);
  await store.update("scans", scan.id, {
    repoDir,
    baselineDir,
    baseSha,
    baseBranch: "main",
    adapter: analysis.adapter,
  });
  const preview = await startSandbox({
    dir: repoDir,
    adapter: analysis.adapter,
    name: scan.id,
    signal: ctx.signal,
    log: (message) => say(scan.id, "orchestrator", message),
  });
  ctx.previews.add(preview);
  ctx.preview = preview;
  const target = new URL(scan.request.liveUrl || preview.url);
  if (scan.request.scope !== "full" && scan.request.pathPrefix)
    target.pathname = scan.request.pathPrefix;
  await store.update("scans", scan.id, { targetUrl: target.href });
  return {};
}
async function exploreNode(state) {
  const ctx = context(state.scanId),
    scan = await store.get("scans", state.scanId);
  await setStage(
    scan.id,
    "explorer",
    "running",
    "Investigating page loads and links",
  );
  const result = await explore({
    scanId: scan.id,
    url: scan.targetUrl,
    scope: scan.request.scope,
    pathPrefix: scan.request.pathPrefix,
    maxPages: scan.request.maxPages,
    accessibilityEngine: "axe",
    signal: ctx.signal,
    onFinding: async (value) => {
      const bug = BugSchema.parse(value);
      await store.insert("bugs", {
        ...bug,
        key: `BUG-${await nextKey("bug")}`,
      });
    },
  });
  for (const value of result.bugs) {
    const bug = BugSchema.parse(value);
    const stored = await store.get("bugs", bug.id);
    await store.update("bugs", bug.id, { ...bug, key: stored.key });
  }
  await store.update("scans", scan.id, {
    pagesVisited: result.pagesVisited,
    counts: countBugs(result.bugs),
  });
  await ctx.preview?.stop();
  ctx.previews.delete(ctx.preview);
  ctx.preview = null;
  await setStage(
    scan.id,
    "explorer",
    "done",
    `${result.pagesVisited.length} pages · ${result.bugs.length} findings`,
  );
  return {};
}
async function localizeNode(state) {
  const ctx = context(state.scanId),
    scan = await store.get("scans", state.scanId);
  await setStage(
    scan.id,
    "localizer",
    "running",
    "Tracing source and inspecting JavaScript",
  );
  const input = (await store.find("bugs", { scanId: scan.id })).map((b) =>
    BugSchema.parse(b),
  );
  const result = await localize({
    scanId: scan.id,
    repoDir: scan.repoDir,
    bugs: input,
    allowAi: scan.request.allowAi,
    signal: ctx.signal,
    auditRunner: async (dir) => {
      const audit = await sandboxAudit(dir, {
        signal: ctx.signal,
        scanId: scan.id,
        log: (message) => say(scan.id, "localizer", message),
      });
      await store.update("scans", scan.id, {
        analysis: {
          lint: "completed",
          audit: audit.message ? "unavailable" : "completed",
          auditDetail: audit.message || "Public dependency audit completed.",
        },
      });
      return audit;
    },
  });
  for (const value of result) {
    const bug = LocalizedBugSchema.parse(value);
    if (await store.get("bugs", bug.id))
      await store.update("bugs", bug.id, bug);
    else
      await store.insert("bugs", {
        ...bug,
        key: `BUG-${await nextKey("bug")}`,
      });
  }
  const all = await store.find("bugs", { scanId: scan.id });
  await setStage(
    scan.id,
    "localizer",
    "done",
    `${all.filter((b) => b.location).length} source locations`,
  );
  const order = { critical: 0, high: 1, medium: 2, low: 3 };
  return {
    queue: all
      .filter(
        (b) =>
          b.location &&
          b.location.confidence !== "low" &&
          b.type !== "static-audit",
      )
      .sort((a, b) => order[a.severity] - order[b.severity])
      .map((b) => b.id),
  };
}
function pick(state) {
  context(state.scanId);
  const [current, ...queue] = state.queue;
  return {
    current: current || null,
    queue,
    attempt: 0,
    previousFailure: null,
    retry: false,
  };
}
async function fixNode(state) {
  const ctx = context(state.scanId),
    scan = await store.get("scans", state.scanId);
  const bug = await store.get("bugs", state.current),
    attempt = state.attempt + 1;
  const existing = await store.find("patches", { scanId: scan.id });
  if (
    state.mode !== "fix" &&
    attempt === 1 &&
    existing.filter((p) => p.diff).length >= scan.request.maxPatches
  )
    return { retry: false, queue: [] };
  const branch = `causix/fix-${bug.key}`.toLowerCase();
  const absolute = path.resolve(scan.repoDir, bug.location.file);
  if (
    !absolute.startsWith(path.resolve(scan.repoDir) + path.sep) ||
    !fs.lstatSync(absolute).isFile()
  )
    throw new Error("Refusing to patch outside the managed source snapshot.");
  if (attempt === 1)
    await git(scan.repoDir, "checkout", "-q", "-B", branch, scan.baseSha);
  const originalCode = fs.readFileSync(absolute, "utf8");
  await setStage(
    scan.id,
    "patcher",
    "running",
    `${bug.key} · attempt ${attempt}`,
  );
  const result = await patch({
    scanId: scan.id,
    repoDir: scan.repoDir,
    bug,
    attempt,
    previousFailure: state.previousFailure,
    allowAi: scan.request.allowAi,
    signal: ctx.signal,
  });
  const id = `patch_${bug.id}`;
  const previous = attempt === 1 ? null : await store.get("patches", id);
  if (!result) {
    if (previous) {
      await store.update("patches", id, {
        status: "failed",
        attempts: [
          ...previous.attempts,
          {
            attempt,
            passed: false,
            inconclusive: false,
            outcome: "unavailable",
            method: "unavailable",
            reason:
              "No alternative safe patch could be generated within the retry policy.",
            at: new Date().toISOString(),
          },
        ],
      });
      await store.update("bugs", bug.id, { status: "failed" });
    } else
      say(
        scan.id,
        "patcher",
        `${bug.key}: no supported automatic fix; retained for manual review.`,
      );
    await git(scan.repoDir, "checkout", "-q", "main");
    return { retry: false, attempt };
  }
  const proposed = PatchSchema.parse(result.patch);
  const applied = applyPatch(originalCode, proposed.diff);
  if (
    proposed.file !== bug.location.file ||
    applied === false ||
    applied !== result.newContent
  )
    throw new Error(
      "The proposed unified diff could not be validated against the source.",
    );
  fs.writeFileSync(absolute, applied);
  await store.update("bugs", bug.id, { status: "patch-drafted" });
  const doc = {
    id,
    scanId: scan.id,
    bugId: bug.id,
    bugKey: bug.key,
    title: bug.title,
    file: proposed.file,
    branch,
    diff: proposed.diff,
    originalCode: originalCode.slice(0, 100000),
    patchedCode: result.newContent.slice(0, 100000),
    codeTruncated:
      originalCode.length > 100000 || result.newContent.length > 100000,
    explanation: proposed.explanation,
    method: proposed.method,
    status: "verification-pending",
    attempts: previous?.attempts || [],
    prUrl: null,
    createdAt: previous?.createdAt || new Date().toISOString(),
  };
  if (await store.get("patches", id)) await store.update("patches", id, doc);
  else await store.insert("patches", doc);
  await setStage(
    scan.id,
    "verifier",
    "running",
    `${bug.key} · baseline and patched checks`,
  );
  const verdict = VerificationResultSchema.parse(
    await verifyLocal({
      scanId: scan.id,
      bug,
      attempt,
      patchedDir: scan.repoDir,
      baselineDir: scan.baselineDir,
      adapter: scan.adapter,
      signal: ctx.signal,
    }),
  );
  const record = {
    attempt,
    ...proposed,
    ...verdict,
    at: new Date().toISOString(),
  };
  const retry =
    !verdict.passed &&
    !verdict.inconclusive &&
    attempt < scan.request.maxAttempts;
  await store.update("patches", id, {
    status: verdict.passed
      ? "verified"
      : verdict.inconclusive
        ? "needs-review"
        : retry
          ? "retrying"
          : "failed",
    reason: verdict.reason,
    attempts: [...doc.attempts, record],
  });
  say(
    scan.id,
    "verifier",
    `${bug.key}: ${verdict.reason}`,
    verdict.passed ? "ok" : verdict.inconclusive ? "info" : "error",
  );
  if (verdict.passed || verdict.inconclusive) {
    await git(scan.repoDir, "add", "--", proposed.file);
    await git(
      scan.repoDir,
      "commit",
      "-q",
      "-m",
      `fix(${bug.key}): ${bug.title.slice(0, 80)}`,
    );
    await store.update("bugs", bug.id, {
      status: verdict.passed ? "verified" : "patch-drafted",
    });
  } else {
    await git(scan.repoDir, "checkout", "-q", "--", ".");
    if (!retry) await store.update("bugs", bug.id, { status: "failed" });
  }
  if (!retry) await git(scan.repoDir, "checkout", "-q", "main");
  return { retry, attempt, previousFailure: verdict.reason };
}
async function finalize(state) {
  context(state.scanId);
  const scan = await store.get("scans", state.scanId);
  const bugs = await store.find("bugs", { scanId: scan.id }),
    patches = await store.find("patches", { scanId: scan.id });
  await setStage(
    scan.id,
    "patcher",
    "done",
    `${patches.length} independent patches`,
  );
  await setStage(
    scan.id,
    "verifier",
    "done",
    `${patches.filter((p) => p.status === "verified").length} verified on branches`,
  );
  const regression = await computeRegression(scan);
  if (regression) RegressionResultSchema.parse(regression);
  await store.update("scans", scan.id, {
    status: "completed",
    finishedAt: new Date().toISOString(),
    counts: countBugs(bugs),
    regression,
  });
  say(
    scan.id,
    "orchestrator",
    `Investigation complete. ${bugs.length} findings; ${patches.filter((p) => p.status === "verified").length} fixes verified on separate branches.`,
    "ok",
  );
  return {};
}
const graph = new StateGraph(State)
  .addNode("prepare", prepare)
  .addNode("explore", exploreNode)
  .addNode("localize", localizeNode)
  .addNode("pick", pick)
  .addNode("fix", fixNode)
  .addNode("finalize", finalize)
  .addConditionalEdges(START, (s) => (s.mode === "fix" ? "pick" : "prepare"), [
    "pick",
    "prepare",
  ])
  .addEdge("prepare", "explore")
  .addEdge("explore", "localize")
  .addEdge("localize", "pick")
  .addConditionalEdges("pick", (s) => (s.current ? "fix" : "finalize"), [
    "fix",
    "finalize",
  ])
  .addConditionalEdges("fix", (s) => (s.retry ? "fix" : "pick"), [
    "fix",
    "pick",
  ])
  .addEdge("finalize", END)
  .compile();

async function execute(id, { mode = "scan", queue = [] } = {}) {
  const controller = new AbortController();
  const ctx = {
    controller,
    signal: controller.signal,
    previews: new Set(),
    cancelled: false,
  };
  ctx.done = new Promise((resolve) => {
    ctx.resolve = resolve;
  });
  contexts.set(id, ctx);
  const timer = setTimeout(
    () =>
      controller.abort(
        new Error(
          "The ten-minute scan budget was reached. Try a smaller page or patch budget.",
        ),
      ),
    600000,
  );
  await store.update("scans", id, {
    status: "running",
    error: null,
    finishedAt: null,
  });
  try {
    await withExecution(ctx.signal, () =>
      graph.invoke({ scanId: id, mode, queue }, { recursionLimit: 10000 }),
    );
  } catch (err) {
    const message = ctx.signal.aborted
      ? ctx.signal.reason?.message || "Scan cancelled."
      : err.message;
    const scan = await store.get("scans", id);
    for (const stage of scan.stages.filter((s) => s.status === "running"))
      await setStage(
        id,
        stage.name,
        ctx.cancelled ? "cancelled" : "failed",
        message.slice(0, 200),
      );
    await store.update("scans", id, {
      status: ctx.cancelled ? "cancelled" : "failed",
      error: message,
      finishedAt: new Date().toISOString(),
      counts: countBugs(await store.find("bugs", { scanId: id })),
    });
    for (const p of await store.find("patches", { scanId: id }))
      if (["verification-pending", "retrying"].includes(p.status))
        await store.update("patches", p.id, {
          status: "needs-review",
          reason: "Execution ended before verification completed.",
        });
    say(id, "orchestrator", message, "error");
  } finally {
    clearTimeout(timer);
    await Promise.allSettled(
      [...ctx.previews].map((preview) => preview.stop()),
    );
    contexts.delete(id);
    store.flush?.();
    ctx.resolve();
  }
}
async function createLocalScan(input) {
  if (
    contexts.size ||
    (await store.find("scans")).some(
      (s) => s.local && ["queued", "running"].includes(s.status),
    )
  )
    throw failure(
      409,
      "An investigation is already active. Wait for it to finish or cancel it.",
    );
  const request = LocalScanRequestSchema.parse(input);
  request.maxAttempts = Math.min(
    request.maxAttempts,
    config.guardrails.maxRetries,
  );
  const project = await store.get("projects", request.projectId);
  if (!project?.supported || !fs.existsSync(project.sourceDir))
    throw failure(
      400,
      "Choose a supported project and complete preflight first.",
    );
  const status = await readiness();
  if (!status.ready)
    throw failure(
      409,
      status.checks
        .filter((c) => !c.ok)
        .map((c) => c.detail)
        .join(" "),
    );
  if (request.liveUrl)
    legacy.assertAllowedTargets({
      repoUrl: "https://github.com/causix/source",
      liveUrl: request.liveUrl,
    });
  const scan = ScanRunSchema.parse({
    id: newId("scan"),
    number: await nextKey("scan", 1),
    local: true,
    projectId: project.id,
    projectKey: project.key,
    projectName: project.name,
    projectDirectory: project.directory,
    adapter: project.adapter,
    repoUrl: project.repoUrl || `${project.kind}://${project.key}`,
    request,
    liveUrl: request.liveUrl || null,
    trigger: project.parentScanId ? "fixed-version" : "manual",
    parentScanId: project.parentScanId || null,
    status: "queued",
    startedAt: new Date().toISOString(),
    finishedAt: null,
    counts: null,
    pagesVisited: [],
    regression: null,
    error: null,
    stages: STAGES.map((name) => ({
      name,
      status: "pending",
      detail: "Waiting",
    })),
  });
  await store.insert("scans", scan);
  void execute(scan.id).catch((err) => {
    console.error("Could not start scan:", err.message);
  });
  return scan;
}
let starting = false;
export async function startLocalScan(input) {
  if (starting || contexts.size)
    throw failure(409, "An investigation is already starting or running.");
  starting = true;
  try {
    return await createLocalScan(input);
  } finally {
    starting = false;
  }
}
export async function startScan(input, user) {
  return input.projectId
    ? startLocalScan(input)
    : legacy.startScan(input, user);
}
export async function cancelScan(id) {
  const scan = await store.get("scans", id);
  if (!scan?.local) return legacy.cancelScan(id);
  const ctx = contexts.get(id);
  if (!ctx) throw failure(409, "This investigation is no longer running.");
  ctx.cancelled = true;
  ctx.controller.abort(new Error("Scan cancelled by the user."));
}
async function createLocalFix(id) {
  const bug = await store.get("bugs", id),
    scan = bug && (await store.get("scans", bug.scanId));
  if (!scan?.local) return legacy.fixBug(id);
  if (contexts.size)
    throw failure(409, "Wait for the active investigation to finish.");
  if (!bug.location || bug.location.confidence === "low")
    throw failure(
      409,
      "This finding does not have a reliable source location.",
    );
  if (!fs.existsSync(scan.repoDir || ""))
    throw failure(
      409,
      "This scan workspace is gone. Import and scan the project again.",
    );
  const status = await readiness();
  if (!status.ready)
    throw failure(
      409,
      "Open Readiness and resolve missing prerequisites first.",
    );
  void execute(scan.id, { mode: "fix", queue: [id] });
  return { queued: true };
}
export async function fixBug(id) {
  if (starting || contexts.size)
    throw failure(409, "Wait for the active investigation to finish.");
  starting = true;
  try {
    return await createLocalFix(id);
  } finally {
    starting = false;
  }
}
export async function testFixedVersion(patchId) {
  if (contexts.size)
    throw failure(409, "Wait for the active investigation to finish.");
  const patch = await store.get("patches", patchId),
    scan = patch && (await store.get("scans", patch.scanId));
  if (!scan?.local || patch.status !== "verified")
    throw failure(
      409,
      "Only a verified local patch can be tested as a fixed version.",
    );
  if (!fs.existsSync(scan.repoDir || ""))
    throw failure(409, "The saved source workspace is no longer available.");
  const sourceDir = path.join(config.dataDir, "projects", newId("fixed"));
  await git(
    path.dirname(scan.repoDir),
    "clone",
    "-q",
    "--no-hardlinks",
    scan.repoDir,
    sourceDir,
  );
  await git(
    sourceDir,
    "checkout",
    "-q",
    "-B",
    "main",
    `origin/${patch.branch}`,
  );
  const project = await registerProject({
    sourceDir,
    kind: "fixed",
    name: scan.projectName,
    projectKey: scan.projectKey,
    repoUrl: scan.repoUrl,
  });
  await store.update("projects", project.id, { parentScanId: scan.id });
  return startLocalScan({
    ...scan.request,
    projectId: project.id,
    liveUrl: "",
    maxPatches: 0,
  });
}
export async function recoverInterrupted() {
  for (const scan of await store.find("scans"))
    if (["queued", "running"].includes(scan.status)) {
      if (scan.local) await cleanupScanSandboxes(scan.id);
      await store.update("scans", scan.id, {
        status: "interrupted",
        finishedAt: new Date().toISOString(),
        error:
          "The local server stopped before this investigation finished. Start a new scan to continue.",
        stages:
          scan.stages?.map((s) =>
            s.status === "running"
              ? { ...s, status: "interrupted", detail: "Server restarted" }
              : s,
          ) || [],
      });
    }
}
export async function shutdownScans() {
  for (const ctx of contexts.values()) {
    ctx.cancelled = true;
    ctx.controller.abort(new Error("The local server is shutting down."));
  }
  await stopAllSandboxes();
  await Promise.race([
    Promise.allSettled([...contexts.values()].map((ctx) => ctx.done)),
    new Promise((resolve) => {
      const timer = setTimeout(resolve, 10000);
      timer.unref?.();
    }),
  ]);
  store.flush?.();
}
