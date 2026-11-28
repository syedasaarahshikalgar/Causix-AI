// Orchestrator: the LangGraph state graph that runs the fixed agent pipeline.
//
//   prepare -> explore -> localize -> pick -> fix -> (retry fix | pick) -> finalize
//
// One graph, two entry modes:
//   mode "scan": the full pipeline for a new scan
//   mode "fix" : re-runs only pick -> fix -> finalize for one bug ("Send to Patcher" in the UI)
//
// The Patcher <-> Verifier retry loop is an explicit conditional edge, capped by
// guardrails.maxRetries (never above MAX_RETRIES), so there is no open-ended autonomy.
// Every handoff between agents is validated against the shared zod schemas.
import fs from "node:fs";
import path from "node:path";
import { Annotation, StateGraph, START, END } from "@langchain/langgraph";
import { config } from "../backend/src/config.js";
import { store, newId, nextKey } from "../backend/src/store.js";
import { emitAgent, emitPipeline, bus } from "../backend/src/events.js";
import { explore } from "../agents/explorer.js";
import { localize, cloneRepo } from "../agents/localizer.js";
import { patch } from "../agents/patcher.js";
import { verify } from "../agents/verifier.js";
import { startPreview } from "../backend/src/sandbox/preview.js";
import {
  git,
  headSha,
  currentBranch,
  snapshot,
} from "../backend/src/lib/git.js";
import {
  openPullRequest,
  markPullRequestReady,
  getToken,
} from "../backend/src/github/index.js";
import { computeRegression } from "../agents/regression.js";
import {
  ScanRequestSchema,
  BugSchema,
  LocalizedBugSchema,
  MAX_RETRIES,
  normalizeGithubRepoUrl,
} from "../shared/schemas.js";

const STAGES = ["explorer", "localizer", "patcher", "verifier"];
const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 };
const httpError = (status, message) =>
  Object.assign(new Error(message), { status });

/* ---------- run bookkeeping (stage rail, cancel flags, preview handles) ---------- */

const trackers = new Map();
const cancelled = new Set();
const previews = new Map();

async function tracker(scanId) {
  if (trackers.has(scanId)) return trackers.get(scanId);
  const scan = await store.get("scans", scanId);
  const stages = scan?.stages?.length
    ? scan.stages
    : STAGES.map((name) => ({ name, status: "pending", detail: "queued" }));
  const t = {
    stages,
    async set(name, status, detail) {
      Object.assign(
        stages.find((s) => s.name === name),
        { status, detail },
      );
      emitPipeline(scanId, stages);
      await store.update("scans", scanId, { stages });
    },
  };
  trackers.set(scanId, t);
  return t;
}

const checkCancelled = (scanId) => {
  if (cancelled.has(scanId))
    throw Object.assign(new Error("Scan cancelled"), { cancelled: true });
};

const log = (scanId, msg, level = "info") =>
  emitAgent(scanId, "orchestrator", msg, level);

/** Validate an agent's output against its schema; drop (and report) anything that does not conform. */
function validateAll(scanId, schema, items, stage) {
  const ok = [];
  for (const item of items) {
    const r = schema.safeParse(item);
    if (r.success) ok.push(r.data);
    else
      log(
        scanId,
        `${stage}: dropped a malformed record (${r.error.issues[0]?.path.join(".")}: ${r.error.issues[0]?.message})`,
        "error",
      );
  }
  return ok;
}

export function countBugs(bugs) {
  const bySeverity = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const b of bugs) bySeverity[b.severity]++;
  return {
    total: bugs.length,
    bySeverity,
    verified: bugs.filter((b) => b.status === "verified").length,
    patched: bugs.filter((b) =>
      ["patch-drafted", "verified"].includes(b.status),
    ).length,
    open: bugs.filter((b) => !["verified", "ignored"].includes(b.status))
      .length,
  };
}

/* ---------- graph state ---------- */

const last = (init) =>
  Annotation({ reducer: (_, next) => next, default: () => init });

const State = Annotation.Root({
  mode: last("scan"),
  scanId: last(null),
  request: last(null),
  repoDir: last(null),
  baseSha: last(null),
  baseBranch: last(null),
  baselineDir: last(null),
  targetUrl: last(null),
  queue: last([]), // bug ids still to fix
  current: last(null), // bug id being fixed
  attempt: last(0),
  lastFailure: last(null),
  outcome: last(null), // retry | verified | needs-review | failed | no-patch
});

/* ---------- nodes ---------- */

async function prepare(state) {
  const { scanId, request } = state;
  checkCancelled(scanId);
  log(scanId, `cloning ${request.repoUrl}`);
  const repoDir = await cloneRepo(request.repoUrl, scanId, await getToken());
  const baseSha = await headSha(repoDir);
  const baseBranch = await currentBranch(repoDir);
  const baselineDir = path.join(config.workDir, scanId, "baseline");
  snapshot(repoDir, baselineDir); // untouched copy the Verifier compares against
  log(scanId, `repo ready at ${baseBranch}@${baseSha.slice(0, 7)}`, "ok");

  let targetUrl = request.liveUrl;
  if (!targetUrl) {
    log(scanId, "no live URL given: building the repo in a sandbox");
    const preview = await startPreview({ dir: repoDir, name: scanId });
    previews.set(scanId, preview);
    targetUrl = preview.url;
    log(
      scanId,
      `sandbox (${preview.mode}) serving the app at ${preview.url}`,
      "ok",
    );
  }
  await store.update("scans", scanId, {
    repoDir,
    baseSha,
    baseBranch,
    baselineDir,
    targetUrl,
  });
  return { repoDir, baseSha, baseBranch, baselineDir, targetUrl };
}

async function exploreNode(state) {
  const { scanId, request, targetUrl } = state;
  checkCancelled(scanId);
  const t = await tracker(scanId);
  await t.set("explorer", "running", "crawling");
  const { bugs, pagesVisited } = await explore({
    scanId,
    url: targetUrl,
    scope: request.scope,
    pathPrefix: request.pathPrefix,
    maxPages: request.maxPages,
  });
  const valid = validateAll(scanId, BugSchema, bugs, "explorer");
  for (const bug of valid)
    await store.insert("bugs", { ...bug, key: `BUG-${await nextKey("bug")}` });
  await store.update("scans", scanId, { pagesVisited });
  await t.set("explorer", "done", `${valid.length} found`);
  return {};
}

async function localizeNode(state) {
  const { scanId, repoDir } = state;
  checkCancelled(scanId);
  const t = await tracker(scanId);
  await t.set("localizer", "running", "mapping to source");
  const bugs = await store.find("bugs", { scanId });
  const localized = validateAll(
    scanId,
    LocalizedBugSchema,
    await localize({ scanId, repoDir, bugs }),
    "localizer",
  );
  let mapped = 0;
  for (const b of localized) {
    if (b.location) mapped++;
    if (await store.get("bugs", b.id)) await store.update("bugs", b.id, b);
    else
      await store.insert("bugs", { ...b, key: `BUG-${await nextKey("bug")}` });
  }
  await t.set("localizer", "done", `${mapped} mapped`);

  // Only runtime bugs mapped with high/medium confidence are patched, worst first.
  const all = await store.find("bugs", { scanId });
  const eligible = all
    .filter(
      (b) =>
        b.source === "runtime" &&
        b.location &&
        b.location.confidence !== "low" &&
        b.status !== "ignored",
    )
    .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])
    .slice(0, config.maxPatchesPerScan)
    .map((b) => b.id);
  log(scanId, `${eligible.length} bug(s) are eligible for an automatic fix`);
  await t.set(
    "patcher",
    "pending",
    eligible.length ? `${eligible.length} queued` : "nothing to fix",
  );
  await t.set(
    "verifier",
    "pending",
    eligible.length ? "queued" : "nothing to verify",
  );
  return { queue: eligible };
}

async function loadScan(state) {
  const scan = await store.get("scans", state.scanId);
  if (!scan?.repoDir || !fs.existsSync(scan.repoDir))
    throw httpError(
      409,
      "The workspace for this scan is gone, so it cannot be patched. Run a new scan.",
    );
  return {
    repoDir: scan.repoDir,
    baseSha: scan.baseSha,
    baseBranch: scan.baseBranch,
    baselineDir: scan.baselineDir,
    request: scan.request,
  };
}

function pick(state) {
  checkCancelled(state.scanId);
  const [next, ...rest] = state.queue;
  return {
    current: next ?? null,
    queue: rest,
    attempt: 0,
    lastFailure: null,
    outcome: null,
  };
}

const maxRetries = () =>
  Math.max(1, Math.min(config.guardrails.maxRetries, MAX_RETRIES));

async function fixNode(state) {
  const { scanId, repoDir, baseSha, baseBranch, baselineDir, request } = state;
  checkCancelled(scanId);
  const t = await tracker(scanId);
  const bug = await store.get("bugs", state.current);
  const attempt = state.attempt + 1;
  const branch = `causix/fix-${bug.key ?? bug.id}`.toLowerCase();
  const abs = path.resolve(repoDir, bug.location.file);
  if (!abs.startsWith(path.resolve(repoDir) + path.sep))
    throw new Error(`refusing to edit outside the repo: ${bug.location.file}`);

  if (attempt === 1)
    await git(repoDir, "checkout", "-q", "-B", branch, baseSha);

  let doc = await store.get("patches", `patch_${bug.id}`);
  if (!doc) {
    doc = await store.insert("patches", {
      id: `patch_${bug.id}`,
      bugId: bug.id,
      bugKey: bug.key,
      scanId,
      title: bug.title,
      file: bug.location.file,
      branch,
      prUrl: null,
      prNumber: null,
      status: "drafting",
      attempts: [],
      diff: "",
      createdAt: new Date().toISOString(),
    });
  } else if (attempt === 1) {
    await store.update("patches", doc.id, {
      status: "drafting",
      attempts: [],
      prUrl: null,
      prNumber: null,
      branch,
    });
    doc.attempts = [];
  }
  const finish = async (attemptRecord, status, bugStatus, extra = {}) => {
    await store.update("patches", doc.id, {
      status,
      attempts: [...doc.attempts, attemptRecord],
      ...extra,
    });
    if (bugStatus) await store.update("bugs", bug.id, { status: bugStatus });
  };

  await t.set("patcher", "running", `${bug.key} · attempt ${attempt}`);
  const result = await patch({
    scanId,
    repoDir,
    bug,
    attempt,
    previousFailure: state.lastFailure,
  });

  if (!result) {
    await finish(
      {
        attempt,
        passed: false,
        reason: "No safe automatic fix could be generated.",
        at: new Date().toISOString(),
      },
      "no-patch",
      null,
    );
    await git(repoDir, "checkout", "-q", baseBranch);
    await git(repoDir, "branch", "-D", branch).catch(() => {});
    return { outcome: "no-patch", attempt };
  }

  fs.writeFileSync(abs, result.newContent);
  await store.update("bugs", bug.id, { status: "patch-drafted" });
  await t.set("verifier", "running", `${bug.key} · re-crawling`);
  const verdict = await verify({
    scanId,
    bug,
    attempt,
    patchedDir: repoDir,
    baselineDir,
  });
  const record = {
    attempt,
    method: result.patch.method,
    explanation: result.patch.explanation,
    diff: result.patch.diff,
    passed: verdict.passed,
    inconclusive: verdict.inconclusive,
    reason: verdict.reason,
    at: new Date().toISOString(),
  };

  if (!verdict.passed && !verdict.inconclusive) {
    await git(repoDir, "checkout", "-q", "--", ".");
    if (attempt < maxRetries()) {
      doc.attempts = [...doc.attempts, record];
      await store.update("patches", doc.id, {
        attempts: doc.attempts,
        diff: result.patch.diff,
        status: "retrying",
      });
      log(
        scanId,
        `${bug.key} failed verification (attempt ${attempt}/${maxRetries()}): ${verdict.reason}`,
        "error",
      );
      return { outcome: "retry", attempt, lastFailure: verdict.reason };
    }
    await finish(record, "failed", "failed", { diff: result.patch.diff });
    await git(repoDir, "checkout", "-q", baseBranch);
    await git(repoDir, "branch", "-D", branch).catch(() => {});
    log(
      scanId,
      `${bug.key} could not be fixed after ${attempt} attempts`,
      "error",
    );
    return { outcome: "failed", attempt };
  }

  // Passed, or inconclusive (kept for human review). Commit the fix on its branch.
  await git(repoDir, "add", result.patch.file);
  await git(
    repoDir,
    "commit",
    "-q",
    "-m",
    `fix(${bug.key}): ${bug.title.slice(0, 70)}\n\n${result.patch.explanation}\n\nVerification: ${verdict.reason}`,
  );
  const passed = verdict.passed;
  let pr = null;
  if (request?.autoPr) {
    try {
      pr = await openPullRequest({
        repoUrl: request.repoUrl,
        repoDir,
        branch,
        baseBranch,
        title: `fix(${bug.key}): ${bug.title.slice(0, 80)}`,
        body: `Automated fix from Causix AI.\n\n**Bug:** ${bug.title}\n**Page:** ${bug.page ?? "n/a"}\n**Root cause:** ${bug.rootCause ?? "see diff"}\n\n**Verification:** ${verdict.reason}\n\n${passed ? "" : "_Verification was inconclusive; please review manually._"}`,
      });
      // Pull requests remain drafts until a human explicitly changes them.
    } catch (err) {
      log(
        scanId,
        `could not open a PR: ${err.message.split("\n")[0]}`,
        "error",
      );
    }
  }
  await finish(
    record,
    passed ? "verified" : "needs-review",
    passed ? "verified" : "patch-drafted",
    {
      diff: result.patch.diff,
      prUrl: pr?.url ?? null,
      prNumber: pr?.number ?? null,
    },
  );
  log(
    scanId,
    `${bug.key} ${passed ? "verified" : "needs review"} on branch ${branch}${pr ? ` · PR ${pr.url}` : ""}`,
    passed ? "ok" : "info",
  );
  await git(repoDir, "checkout", "-q", baseBranch);
  return { outcome: passed ? "verified" : "needs-review", attempt };
}

async function finalize(state) {
  const { scanId, mode } = state;
  const t = await tracker(scanId);
  const bugs = await store.find("bugs", { scanId });
  const patches = await store.find("patches", { scanId });
  const verified = patches.filter((p) => p.status === "verified").length;
  const failed = patches.filter((p) => p.status === "failed").length;
  const review = patches.filter((p) => p.status === "needs-review").length;
  await t.set(
    "patcher",
    "done",
    patches.length ? `${patches.length} patched` : "nothing to fix",
  );
  await t.set(
    "verifier",
    failed ? "fail" : "done",
    patches.length
      ? `${verified} verified${failed ? ` · ${failed} failed` : ""}${review ? ` · ${review} to review` : ""}`
      : "nothing to verify",
  );
  const counts = countBugs(bugs);

  if (mode === "scan") {
    const scan = await store.get("scans", scanId);
    const regression = await computeRegression(scan).catch(() => null);
    await store.update("scans", scanId, {
      counts,
      regression,
      status: "completed",
      finishedAt: new Date().toISOString(),
    });
    log(
      scanId,
      `scan complete: ${counts.total} bugs, ${verified} fixes verified`,
      "ok",
    );
  } else {
    await store.update("scans", scanId, { counts });
  }
  return {};
}

/* ---------- graph wiring ---------- */

let compiled;
function graph() {
  if (compiled) return compiled;
  compiled = new StateGraph(State)
    .addNode("prepare", prepare)
    .addNode("explore", exploreNode)
    .addNode("localize", localizeNode)
    .addNode("loadScan", loadScan)
    .addNode("pick", pick)
    .addNode("fix", fixNode)
    .addNode("finalize", finalize)
    .addConditionalEdges(
      START,
      (s) => (s.mode === "fix" ? "loadScan" : "prepare"),
      ["loadScan", "prepare"],
    )
    .addEdge("prepare", "explore")
    .addEdge("explore", "localize")
    .addEdge("localize", "pick")
    .addEdge("loadScan", "pick")
    .addConditionalEdges("pick", (s) => (s.current ? "fix" : "finalize"), [
      "fix",
      "finalize",
    ])
    .addConditionalEdges(
      "fix",
      (s) => (s.outcome === "retry" ? "fix" : "pick"),
      ["fix", "pick"],
    )
    .addEdge("finalize", END)
    .compile();
  return compiled;
}

/* ---------- public API ---------- */

const waiting = [];
let active = 0;
function enqueue(job) {
  waiting.push(job);
  pump();
}
async function pump() {
  if (active >= config.maxConcurrentScans || !waiting.length) return;
  active++;
  const job = waiting.shift();
  try {
    await job();
  } finally {
    active--;
    pump();
  }
}

/** Reject targets the server should never reach (cloud metadata, local repo paths when disabled). */
export function assertAllowedTargets({ repoUrl, liveUrl }) {
  const repo = new URL(repoUrl);
  if (repo.protocol === "file:") {
    if (!config.allowLocalRepos)
      throw httpError(
        400,
        "Local repositories are disabled. Use a https://github.com/owner/repo URL.",
      );
  } else if (repo.protocol !== "https:" || repo.hostname !== "github.com") {
    throw httpError(
      400,
      "Repository must be a https://github.com/owner/repo URL.",
    );
  }
  if (liveUrl) {
    const live = new URL(liveUrl);
    if (!["http:", "https:"].includes(live.protocol))
      throw httpError(400, "Live URL must be http or https.");
    if (/^169\.254\.|^metadata\.google\.internal$/.test(live.hostname))
      throw httpError(400, "That address is not allowed as a scan target.");
  }
}

export async function startScan(input, user) {
  const normalizedInput = {
    ...input,
    repoUrl: normalizeGithubRepoUrl(input.repoUrl),
  };
  const parsed = ScanRequestSchema.safeParse(normalizedInput);
  if (!parsed.success)
    throw httpError(
      400,
      parsed.error.issues
        .map((i) => `${i.path.join(".") || "request"}: ${i.message}`)
        .join("; "),
    );
  const request = { ...parsed.data, liveUrl: parsed.data.liveUrl || undefined };
  assertAllowedTargets(request);
  const scan = await store.insert("scans", {
    id: newId("scan"),
    number: await nextKey("scan", 1),
    repoUrl: request.repoUrl,
    liveUrl: request.liveUrl ?? null,
    request,
    trigger: request.trigger,
    user: user?.uid ?? null,
    status: "queued",
    startedAt: new Date().toISOString(),
    finishedAt: null,
    stages: STAGES.map((name) => ({
      name,
      status: "pending",
      detail: "queued",
    })),
    counts: null,
    error: null,
    regression: null,
    pagesVisited: [],
  });
  enqueue(() => runScan(scan.id));
  return scan;
}

async function runScan(scanId) {
  const scan = await store.get("scans", scanId);
  await store.update("scans", scanId, { status: "running" });
  log(scanId, `scan #${scan.number} started for ${scan.repoUrl}`);
  try {
    await graph().invoke(
      { mode: "scan", scanId, request: scan.request },
      { recursionLimit: 2000 },
    );
  } catch (err) {
    const t = await tracker(scanId);
    const running = t.stages.find((s) => s.status === "running");
    if (running)
      await t.set(running.name, "fail", err.cancelled ? "cancelled" : "failed");
    await store.update("scans", scanId, {
      status: err.cancelled ? "cancelled" : "failed",
      error: err.message,
      finishedAt: new Date().toISOString(),
    });
    log(
      scanId,
      err.cancelled
        ? "scan cancelled"
        : `scan failed: ${err.message.split("\n")[0]}`,
      "error",
    );
  } finally {
    cancelled.delete(scanId);
    await previews
      .get(scanId)
      ?.stop()
      .catch(() => {});
    previews.delete(scanId);
  }
}

/** Re-run Patcher -> Verifier for one bug ("Send to Patcher"). Runs in the background. */
export async function fixBug(bugId) {
  const bug = await store.get("bugs", bugId);
  if (!bug) throw httpError(404, "Bug not found");
  if (!bug.location)
    throw httpError(
      409,
      "This bug is not mapped to a source file yet, so it cannot be patched.",
    );
  const scan = await store.get("scans", bug.scanId);
  if (["queued", "running"].includes(scan?.status))
    throw httpError(409, "The scan is still running. Wait for it to finish.");
  await store.update("bugs", bugId, { status: "localized" });
  enqueue(async () => {
    log(bug.scanId, `manual fix requested for ${bug.key}`);
    try {
      await graph().invoke(
        { mode: "fix", scanId: bug.scanId, queue: [bugId] },
        { recursionLimit: 200 },
      );
    } catch (err) {
      log(bug.scanId, `fix run failed: ${err.message.split("\n")[0]}`, "error");
    }
  });
  return { queued: true };
}

export async function cancelScan(scanId) {
  const scan = await store.get("scans", scanId);
  if (!scan) throw httpError(404, "Scan not found");
  if (scan.status === "queued") {
    await store.update("scans", scanId, {
      status: "cancelled",
      finishedAt: new Date().toISOString(),
    });
    return;
  }
  if (scan.status !== "running")
    throw httpError(409, "Only queued or running scans can be cancelled.");
  cancelled.add(scanId);
}

export { bus };
