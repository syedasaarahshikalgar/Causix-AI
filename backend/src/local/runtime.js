import fs from "node:fs";
import { birthdayLetter } from "../personal/birthday.js";
import path from "node:path";
import express from "express";
import { Server } from "socket.io";
import { ZodError } from "zod";
import { ProjectPreflightRequestSchema } from "../../../shared/schemas.js";
import { config } from "../config.js";
import { store, initStore, withOwner } from "../store.js";
import { bus, getHistory } from "../events.js";
import { createApi, loadSettings } from "../api.js";
import { readiness } from "./readiness.js";
import { preflightProject, importFolder, publicProject } from "./projects.js";
import {
  startLocalScan,
  fixBug,
  testFixedVersion,
  recoverInterrupted,
  shutdownScans,
} from "../../../orchestration/pipeline.js";
import { openSnapshotPullRequest, getToken } from "../github/index.js";
import { createAccountAuth } from "./accounts.js";

const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);
const httpError = (status, message) =>
  Object.assign(new Error(message), { status });
const safeScan = ({ repoDir, baselineDir, ...scan }) => scan;
function trustedRequest(req) {
  const host = req.headers.host;
  const allowed = [
    `127.0.0.1:${req.socket.localPort}`,
    `localhost:${req.socket.localPort}`,
    `[::1]:${req.socket.localPort}`,
  ];
  if (!allowed.includes(host)) return false;
  try {
    return !req.headers.origin || new URL(req.headers.origin).host === host;
  } catch {
    return false;
  }
}
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

export async function attachLocalRuntime(app, server, { resetSessions = false } = {}) {
  config.publicApiUrl = `http://127.0.0.1:${server.address().port}`;
  config.clientOrigin = config.publicApiUrl;
  await initStore({ local: true });
  await recoverInterrupted();
  await loadSettings();
  config.guardrails.blockDestructive = true;
  config.guardrails.respectRobots = true;
  config.guardrails.maxRequestsPerMinute = Math.min(
    120,
    config.guardrails.maxRequestsPerMinute,
  );
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    if (
      (req.path.startsWith("/api") || req.path.startsWith("/screenshots")) &&
      !trustedRequest(req)
    )
      return res.status(403).json({
        error:
          "The local workspace accepts requests only from its own loopback address.",
      });
    if (req.path.startsWith("/api")) {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
    }
    next();
  });
  app.use(express.json({ limit: "1mb" }));
  const auth = createAccountAuth({
    file: path.join(config.dataDir, "accounts.sqlite"),
    legacyUsers: await store.find("users"),
    resetSessions,
  });
  app.use("/api/auth", auth.router);
  app.use(["/api", "/screenshots"], auth.requireSession);
  app.get("/api/personal/birthday", birthdayLetter);
  app.use(["/api", "/screenshots"], (req, res, next) =>
    withOwner(req.user.uid, () => next()),
  );
  app.use(["/api", "/screenshots"], wrap(async (req, _res, next) => {
    const match = req.path.match(/^\/(scans|bugs|patches)\/([^/]+)/);
    const restoring = req.method === "POST" && /^\/scans\/[^/]+\/restore$/.test(req.path);
    if (match && !(await store.get(match[1], match[2], { includeDeleted: restoring })))
      throw httpError(404, "Record not found.");
    if (req.baseUrl === "/screenshots") {
      const scans = await store.find("scans");
      const relative = decodeURIComponent(req.path).replace(/^\//, "");
      if (!scans.some((scan) => relative.startsWith(`${scan.id}_`) && /^\d+\.png$/.test(relative.slice(scan.id.length + 1))))
        throw httpError(404, "Screenshot not found.");
    }
    next();
  }));
  const local = express.Router();
  local.get("/scans", wrap(async (req, res) => {
    const deleted = req.query.deleted === "true";
    const scans = (await store.find("scans", { status: req.query.status || undefined }, { includeDeleted: deleted }))
      .filter(scan => Boolean(scan.deletedAt) === deleted)
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    res.json(scans.map(safeScan));
  }));
  local.delete("/scans/:id", wrap(async (req, res) => {
    const scan = await store.get("scans", req.params.id);
    if (!scan) throw httpError(404, "Scan not found.");
    if (["queued", "running"].includes(scan.status)) throw httpError(409, "Cancel this run and wait for it to stop before removing it.");
    await store.update("scans", scan.id, { deletedAt: new Date().toISOString() });
    store.flush?.();
    req.app.get("causix-io")?.to(`user:${req.user.uid}`).emit("record", { collection: "scans", scanId: scan.id });
    res.json({ ok: true });
  }));
  local.post("/scans/:id/restore", wrap(async (req, res) => {
    const scan = await store.get("scans", req.params.id, { includeDeleted: true });
    if (!scan) throw httpError(404, "Scan not found.");
    await store.update("scans", scan.id, { deletedAt: null }, { includeDeleted: true });
    store.flush?.();
    res.json({ ok: true });
  }));
  local.get(
    "/runtime/status",
    wrap(async (_req, res) => res.json(await readiness())),
  );
  local.get(
    "/projects",
    wrap(async (_req, res) =>
      res.json((await store.find("projects")).map(publicProject)),
    ),
  );
  local.post(
    "/projects/preflight",
    wrap(async (req, res) =>
      res.json(
        await preflightProject(ProjectPreflightRequestSchema.parse(req.body)),
      ),
    ),
  );
  local.post(
    "/projects/import",
    wrap(async (req, res) => res.status(201).json(await importFolder(req))),
  );
  local.post(
    "/scans",
    wrap(async (req, res) =>
      res.status(202).json(await startLocalScan(req.body)),
    ),
  );
  local.post(
    "/bugs/:id/fix",
    wrap(async (req, res) => {
      const bug = await store.get("bugs", req.params.id),
        scan = bug && (await store.get("scans", bug.scanId));
      if (!scan?.local)
        throw httpError(
          409,
          "This historical finding must be rescanned in the local workspace before generating a fix.",
        );
      res.status(202).json(await fixBug(bug.id));
    }),
  );
  local.get(
    "/scans/:id/report",
    wrap(async (req, res) => {
      const scan = await store.get("scans", req.params.id);
      if (!scan) throw httpError(404, "Scan not found.");
      const bugs = await store.find("bugs", { scanId: scan.id }),
        patches = await store.find("patches", { scanId: scan.id });
      const report = {
        version: 2,
        scan: safeScan(scan),
        bugs,
        patches,
        events: getHistory(scan.id),
        regression: scan.regression,
      };
      if (req.query.format !== "html") {
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="causix-scan-${scan.number}.json"`,
        );
        return res.json(report);
      }
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="causix-scan-${scan.number}.html"`,
      );
      res.type("html").send(
        `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Causix scan ${scan.number}</title><style>body{font:16px/1.7 system-ui;max-width:960px;margin:40px auto;padding:0 24px;color:#1a1730}article{border:1px solid #ddd5eb;border-radius:12px;padding:22px;margin:20px 0}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f5f2fa;padding:16px;border-radius:8px;font-size:13px}small{color:#625971}h1{font-size:32px}h2{font-size:19px}</style></head><body><h1>Causix · Investigation #${scan.number}</h1><p>${esc(scan.projectName || scan.repoUrl)} · ${esc(scan.status)}</p><p>${bugs.length} findings. ${patches.filter((p) => p.status === "verified").length} fixes verified on independent branches. Original source was not modified.</p>${bugs
          .map((b) => {
            const p = patches.find((p) => p.bugId === b.id);
            return `<article><small>${esc(b.key)} · ${esc(b.severity)} · ${esc(b.type)}</small><h2>${esc(b.title)}</h2><p>${esc(b.description)}</p><p>${esc(b.rootCause)}</p><pre>${esc(b.location ? `${b.location.file}:${b.location.line || "?"} · ${b.location.confidence} confidence` : "No reliable source location")}</pre>${b.domSnapshot ? `<pre>${esc(b.domSnapshot)}</pre>` : ""}${p ? `<h3>Proposed patch · ${esc(p.status)}</h3><pre>${esc(p.diff)}</pre><p>${esc(p.reason || p.attempts?.at(-1)?.reason)}</p>` : ""}</article>`;
          })
          .join(
            "",
          )}<h2>Verification limits</h2><p>Checks reproduce specific observable failures. A verified patch is not a complete functional or accessibility assessment. Review individual and combined changes before applying them.</p></body></html>`,
      );
    }),
  );
  local.post(
    "/patches/:id/test-fixed",
    wrap(async (req, res) =>
      res.status(202).json(await testFixedVersion(req.params.id)),
    ),
  );
  local.post(
    "/patches/:id/pr",
    wrap(async (req, res) => {
      const patch = await store.get("patches", req.params.id),
        scan = patch && (await store.get("scans", patch.scanId));
      if (
        !scan?.local ||
        patch.status !== "verified" ||
        !/^https:\/\/github\.com\//.test(scan.repoUrl)
      )
        throw httpError(
          409,
          "Draft PRs require a verified patch from a public GitHub project.",
        );
      if (!(await getToken()))
        throw httpError(
          409,
          "Configure the optional GitHub connection in Settings before creating a draft PR.",
        );
      if (patch.prUrl)
        return res.json({ url: patch.prUrl, number: patch.prNumber });
      const project = await store.get("projects", scan.projectId);
      const pr = await openSnapshotPullRequest({
        project,
        patch,
        scanId: scan.id,
      });
      if (!pr) throw httpError(409, "The GitHub connection is unavailable.");
      await store.update("patches", patch.id, {
        prUrl: pr.url,
        prNumber: pr.number,
      });
      res.status(201).json(pr);
    }),
  );
  app.use("/api", local);
  fs.mkdirSync(path.join(config.dataDir, "screenshots"), { recursive: true });
  app.use(
    "/screenshots",
    express.static(path.join(config.dataDir, "screenshots")),
  );
  app.use("/api", createApi({ local: true }));
  app.use("/api", (_req, res) =>
    res.status(404).json({ error: "Local API endpoint not found." }),
  );
  app.use((err, _req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err instanceof ZodError ? 400 : err.status || 500;
    const message =
      err instanceof ZodError
        ? err.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")
        : err.message;
    if (status >= 500) console.error(err);
    res
      .status(status)
      .json({ error: message || "The local request could not complete." });
  });
  const io = new Server(server, {
    allowRequest: (req, done) => done(null, trustedRequest(req)),
    cors: { origin: false },
  });
  app.set("causix-io", io);
  io.use(auth.authenticateSocket);
  io.use((socket, next) => {
    socket.join(`user:${socket.data.user.uid}`);
    next();
  });
  // Session expiry also closes an already-connected live feed.
  const sessionSweep = setInterval(() => {
    for (const socket of io.sockets.sockets.values())
      if (!auth.session(socket.request)) socket.disconnect(true);
  }, 30000);
  sessionSweep.unref();
  const listeners = ["agent", "pipeline", "record"].map((name) => {
    const listener = async (event) => {
      if (!event.scanId) return;
      const scan = await store.get("scans", event.scanId);
      if (scan?.ownerId) io.to(`user:${scan.ownerId}`).emit(name, event);
    };
    bus.on(name, listener);
    return [name, listener];
  });
  return {
    async close() {
      await shutdownScans();
      for (const [name, listener] of listeners) bus.off(name, listener);
      io.close();
      clearInterval(sessionSweep);
      auth.close();
      store.flush?.();
    },
  };
}
