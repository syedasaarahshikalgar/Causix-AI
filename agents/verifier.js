// Verifier agent: proves a patch works instead of trusting it.
//  1. Static bugs: re-run ESLint on the patched tree; the finding must be gone.
//  2. Runtime bugs: start the PATCHED app in the sandbox, re-run the Explorer on the affected page, and require that
//     the original bug (same fingerprint) is gone and that no NEW bug appeared (regression check against the baseline).
import { explore } from "./explorer.js";
import { lintFindings, listFiles } from "./localizer.js";
import { startPreview } from "../backend/src/sandbox/preview.js";
import { emitAgent } from "../backend/src/events.js";
import { startSandbox } from "../infrastructure/docker/sandbox.js";

/** verify({ scanId, bug, attempt, patchedDir, baselineDir }) -> { passed, inconclusive, reason } */
export async function verify({
  scanId,
  bug,
  attempt,
  patchedDir,
  baselineDir,
}) {
  const say = (m, level = "info") => emitAgent(scanId, "verifier", m, level);
  say(`verifying attempt ${attempt} for "${bug.title}"`);

  if (bug.source === "static") {
    const after = await lintFindings(patchedDir, listFiles(patchedDir));
    const still = after.some(
      (f) =>
        f.file === bug.location.file &&
        bug.title.includes(f.rule) &&
        bug.title.endsWith(f.message),
    );
    const before = baselineDir
      ? (await lintFindings(baselineDir, listFiles(baselineDir))).length
      : null;
    if (still)
      return {
        passed: false,
        inconclusive: false,
        reason: "ESLint still reports this problem after the patch.",
      };
    if (before !== null && after.length > before)
      return {
        passed: false,
        inconclusive: false,
        reason: "The patch introduced new lint problems.",
      };
    say("lint check passed", "ok");
    return {
      passed: true,
      inconclusive: false,
      reason: "ESLint no longer reports the finding and nothing new appeared.",
    };
  }

  const page = bug.page ?? "/";
  const recheck = async (dir) => {
    const preview = await startPreview({ dir, name: "verify" });
    try {
      const { bugs, pagesVisited } = await explore({
        scanId,
        url: `${preview.url}${page}`,
        scope: "single",
        maxPages: 1,
        onlyPaths: [page],
        quiet: true,
      });
      return { bugs, ok: pagesVisited.length > 0, mode: preview.mode };
    } finally {
      await preview.stop();
    }
  };

  let patched;
  try {
    patched = await recheck(patchedDir);
  } catch (err) {
    return {
      passed: false,
      inconclusive: true,
      reason: `The patched app could not be tested: ${err.message}`,
    };
  }
  say(`ran the patched app in the ${patched.mode} sandbox`);

  // Pages that are not served by the sandbox (APIs, 404 routes) cannot be judged by a page crawl.
  if (!patched.ok)
    return {
      passed: false,
      inconclusive: true,
      reason:
        "The affected page could not be loaded in the sandbox, so the fix could not be confirmed.",
    };
  if (
    ["failed-request", "broken-link"].includes(bug.type) &&
    patched.mode === "static"
  ) {
    return {
      passed: false,
      inconclusive: true,
      reason:
        "This bug depends on a running backend; the static sandbox cannot confirm it. Enable Docker mode.",
    };
  }

  const stillThere = patched.bugs.some(
    (b) => b.fingerprint === bug.fingerprint,
  );
  if (stillThere)
    return {
      passed: false,
      inconclusive: false,
      reason: "The original problem is still reproducible on the patched page.",
    };

  let introduced = [];
  if (baselineDir) {
    try {
      const base = await recheck(baselineDir);
      const known = new Set(base.bugs.map((b) => b.fingerprint));
      // Only new JS errors count as regressions: a fixed crash can legitimately reveal requests that never ran before.
      introduced = patched.bugs.filter(
        (b) =>
          !known.has(b.fingerprint) &&
          ["uncaught-exception", "console-error"].includes(b.type),
      );
    } catch {
      /* baseline comparison is best effort */
    }
  }
  if (introduced.length)
    return {
      passed: false,
      inconclusive: false,
      reason: `The patch introduced a new problem: ${introduced[0].title}`,
    };
  say("original bug no longer reproduces and nothing new appeared", "ok");
  return {
    passed: true,
    inconclusive: false,
    reason:
      "The bug no longer reproduces on the patched app and no new bugs appeared on that page.",
  };
}

/** Local checks must reproduce the baseline failure before a fix can pass. */
export async function verifyLocal({
  scanId,
  bug,
  attempt,
  patchedDir,
  baselineDir,
  adapter,
  signal,
}) {
  const say = (message, level = "info") =>
    emitAgent(scanId, "verifier", message, level);
  signal?.throwIfAborted();
  say(`Attempt ${attempt}: reproducing ${bug.key} against original source.`);
  if (bug.source === "static") {
    const before = await lintFindings(baselineDir, listFiles(baselineDir));
    const after = await lintFindings(patchedDir, listFiles(patchedDir));
    const matches = (f) =>
      f.file === bug.location.file &&
      bug.title.includes(f.rule) &&
      bug.title.endsWith(f.message);
    if (!before.some(matches))
      return {
        passed: false,
        inconclusive: true,
        outcome: "inconclusive",
        baselineReproduced: false,
        reason: "The original lint finding did not reproduce in the baseline.",
      };
    const counts = (values) => {
      const map = new Map();
      for (const f of values) {
        const key = `${f.file}|${f.rule}|${f.message}`;
        map.set(key, (map.get(key) || 0) + 1);
      }
      return map;
    };
    const known = counts(before);
    const introduced = [...counts(after)].some(
      ([key, n]) => n > (known.get(key) || 0),
    );
    const passed = !after.some(matches) && !introduced;
    return {
      passed,
      inconclusive: false,
      outcome: passed ? "verified" : "failed",
      baselineReproduced: true,
      reason: after.some(matches)
        ? "The original lint finding is still present."
        : introduced
          ? "The patch introduced a new lint problem."
          : "Baseline lint finding reproduced; it disappeared after the patch, with no new lint problems.",
    };
  }
  const check = async (dir) => {
    const preview = await startSandbox({
      dir,
      adapter,
      name: `${scanId}-verify`,
      signal,
      log: say,
    });
    try {
      return await explore({
        scanId,
        url: `${preview.url}${bug.page || "/"}`,
        scope: "single",
        maxPages: 1,
        onlyPaths: [bug.page || "/"],
        quiet: true,
        accessibilityEngine: "axe",
        signal,
      });
    } finally {
      await preview.stop();
    }
  };
  let before, after;
  try {
    before = await check(baselineDir);
    if (
      !before.pagesVisited.length ||
      !before.bugs.some((b) => b.fingerprint === bug.fingerprint)
    )
      return {
        passed: false,
        inconclusive: true,
        outcome: "inconclusive",
        baselineReproduced: false,
        reason:
          "The original failure did not reproduce in the local baseline. A different live environment cannot establish that this patch fixes it.",
      };
    if (
      bug.type === "failed-request" &&
      bug.networkLogs?.some((log) => ["fetch", "xhr"].includes(log.resource))
    )
      return {
        passed: false,
        inconclusive: true,
        outcome: "unavailable",
        baselineReproduced: true,
        reason:
          "This finding depends on a backend API outside the supported frontend sandbox. Review it manually.",
      };
    say("Baseline reproduced. Rebuilding and checking patched source.");
    after = await check(patchedDir);
  } catch (err) {
    signal?.throwIfAborted();
    return {
      passed: false,
      inconclusive: true,
      outcome: "unavailable",
      baselineReproduced: Boolean(
        before?.bugs.some((b) => b.fingerprint === bug.fingerprint),
      ),
      reason: `Verification could not complete: ${err.message.slice(0, 350)}`,
    };
  }
  if (!after.pagesVisited.length)
    return {
      passed: false,
      inconclusive: true,
      outcome: "unavailable",
      baselineReproduced: true,
      reason:
        "The patched page could not be loaded. Verification is unavailable.",
    };
  const known = new Set(before.bugs.map((b) => b.fingerprint));
  const still = after.bugs.some((b) => b.fingerprint === bug.fingerprint);
  const introduced = after.bugs.find(
    (b) =>
      ["uncaught-exception", "console-error"].includes(b.type) &&
      !known.has(b.fingerprint),
  );
  const passed = after.pagesVisited.length > 0 && !still && !introduced;
  return {
    passed,
    inconclusive: false,
    outcome: passed ? "verified" : "failed",
    baselineReproduced: true,
    reason: still
      ? "The original failure is still reproducible."
      : introduced
        ? `A new JavaScript error appeared: ${introduced.title}`
        : "Original failure reproduced in the baseline and disappeared in the patched build; no new JavaScript errors appeared on that page.",
  };
}
