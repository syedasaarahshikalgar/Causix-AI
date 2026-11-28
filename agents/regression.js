// Regression view: compares a scan with the previous scan of the same repository by bug fingerprint.
import { store } from "../backend/src/store.js";

/** computeRegression(scan) -> { previousScanId, new, resolved, recurring } | null (null for the first scan of a repo) */
export async function computeRegression(scan) {
  const scans = (
    await store.find(
      "scans",
      scan.local ? { projectKey: scan.projectKey } : { repoUrl: scan.repoUrl },
    )
  )
    .filter(
      (s) =>
        s.id !== scan.id &&
        s.status === "completed" &&
        s.startedAt < scan.startedAt,
    )
    .filter(
      (s) =>
        !scan.local ||
        JSON.stringify([
          s.request.scope,
          s.request.pathPrefix,
          s.request.maxPages,
        ]) ===
          JSON.stringify([
            scan.request.scope,
            scan.request.pathPrefix,
            scan.request.maxPages,
          ]),
    )
    .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
  const prev = scans[0];
  if (!prev) return null;
  const [now, before] = await Promise.all([
    store.find("bugs", { scanId: scan.id }),
    store.find("bugs", { scanId: prev.id }),
  ]);
  const slim = (b) => ({
    id: b.id,
    key: b.key,
    title: b.title,
    severity: b.severity,
    type: b.type,
    page: b.page,
    fingerprint: b.fingerprint,
  });
  const prevPrints = new Set(before.map((b) => b.fingerprint));
  const nowPrints = new Set(now.map((b) => b.fingerprint));
  return {
    previousScanId: prev.id,
    new: now.filter((b) => !prevPrints.has(b.fingerprint)).map(slim),
    resolved: before
      .filter(
        (b) =>
          !nowPrints.has(b.fingerprint) &&
          (!scan.local ||
            (b.source === "static" &&
              (b.type !== "static-audit" ||
                scan.analysis?.audit === "completed")) ||
            (scan.pagesVisited || []).some((p) => {
              try {
                return new URL(p).pathname === b.page;
              } catch {
                return p === b.page;
              }
            })),
      )
      .map(slim),
    recurring: now.filter((b) => prevPrints.has(b.fingerprint)).map(slim),
  };
}
