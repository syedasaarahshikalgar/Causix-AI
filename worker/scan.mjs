// Compatibility CLI: uses the same local LangGraph + Docker engine as the UI.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "causix-cli-"));
const output = path.resolve(process.env.CAUSIX_REPORT_DIR || "scan-output");
process.env.DATA_DIR = path.join(temporary, "data");
process.env.WORK_DIR = path.join(temporary, "work");
process.env.LLM_PROVIDERS = "mock";
fs.mkdirSync(output, { recursive: true });
const { initStore } = await import("../backend/src/store.js");
const store = await initStore({ local: true });
const { preflightProject, registerProject } =
  await import("../backend/src/local/projects.js");
const { startLocalScan, cancelScan, shutdownScans } =
  await import("../orchestration/pipeline.js");
const { bus, getHistory } = await import("../backend/src/events.js");
const repository = process.env.SCAN_REPOSITORY || "sample";
const startedAt = new Date().toISOString();
let scan;
const report = {
  version: 1,
  repository,
  startedAt,
  finishedAt: null,
  status: "failed",
  pages: [],
  bugs: [],
  patches: [],
  events: [],
  stages: [],
  error: null,
  limitations: [
    "Checks supported frontend page loads, not authenticated or multi-step workflows.",
    "Patches are independently verified on managed branches. Original source is unchanged.",
  ],
};
bus.on("agent", (e) => console.log(`[${e.agent}] ${e.message}`));
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => {
    if (scan) void cancelScan(scan.id).catch(() => {});
  });
try {
  const project = process.env.SCAN_LOCAL_DIR
    ? await registerProject({
        sourceDir: fs.realpathSync(process.env.SCAN_LOCAL_DIR),
        kind: "import",
        name: repository,
        directory: process.env.SCAN_DIRECTORY || "",
      })
    : await preflightProject({
        source:
          repository === "sample"
            ? { kind: "sample" }
            : { kind: "github", repoUrl: repository },
        directory: process.env.SCAN_DIRECTORY || "",
      });
  if (!project.supported) throw new Error(project.reason);
  if (process.env.SCAN_ADAPTER && process.env.SCAN_ADAPTER !== project.adapter)
    throw new Error(
      `Project preflight detected ${project.adapter}; the requested adapter is not compatible.`,
    );
  scan = await startLocalScan({
    projectId: project.id,
    maxPages: Number(process.env.SCAN_MAX_PAGES || 5),
    maxPatches: Number(process.env.SCAN_MAX_PATCHES || 3),
    maxAttempts: Number(process.env.SCAN_MAX_ATTEMPTS || 2),
  });
  do {
    await new Promise((resolve) => setTimeout(resolve, 250));
    scan = await store.get("scans", scan.id);
  } while (["queued", "running"].includes(scan.status));
  const bugs = await store.find("bugs", { scanId: scan.id });
  let screenshots = 0;
  for (const bug of bugs) {
    if (bug.screenshot && screenshots < 3) {
      const file = path.join(
        process.env.DATA_DIR,
        bug.screenshot.replace(/^\//, ""),
      );
      if (fs.existsSync(file) && fs.statSync(file).size < 180000) {
        bug.evidence =
          "data:image/png;base64," + fs.readFileSync(file).toString("base64");
        screenshots++;
      }
    }
    delete bug.screenshot;
  }
  Object.assign(report, {
    status: scan.status,
    adapter: scan.adapter,
    commit: scan.baseSha,
    pages: scan.pagesVisited.map((p) => new URL(p).pathname),
    bugs,
    patches: await store.find("patches", { scanId: scan.id }),
    events: getHistory(scan.id),
    stages: scan.stages,
    error: scan.error,
  });
  if (scan.status !== "completed") process.exitCode = 1;
} catch (err) {
  report.error = err.message;
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await shutdownScans();
  report.finishedAt = new Date().toISOString();
  report.durationMs = Date.parse(report.finishedAt) - Date.parse(startedAt);
  report.counts = {
    total: report.bugs.length,
    verified: report.patches.filter((p) => p.status === "verified").length,
    critical: report.bugs.filter((b) => b.severity === "critical").length,
    localized: report.bugs.filter((b) => b.location).length,
  };
  if (Buffer.byteLength(JSON.stringify(report)) > 3 * 1024 * 1024)
    report.bugs.forEach((b) => {
      delete b.evidence;
    });
  fs.writeFileSync(path.join(output, "report.json"), JSON.stringify(report));
  console.log(`Report saved to ${path.join(output, "report.json")}`);
  fs.rmSync(temporary, { recursive: true, force: true });
}
