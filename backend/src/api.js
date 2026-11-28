// REST API. Everything the 12 screens need, backed by the store.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import express from "express";
import { z } from "zod";
import { config } from "./config.js";
import { store } from "./store.js";
import {
  authenticateLocalUser,
  createLocalToken,
  createLocalUser,
  requireAuth,
  authEnabled,
  authMode,
} from "./auth.js";
import { getHistory } from "./events.js";
import { startScan, cancelScan, fixBug, countBugs } from "./graph/pipeline.js";
import { computeRegression } from "./agents/regression.js";
import { answer } from "./chat.js";
import { renderBugReport } from "./report.js";
import { listFiles } from "./agents/localizer.js";
import { dockerAvailable } from "./sandbox/preview.js";
import {
  githubStatus,
  oauthUrl,
  exchangeOAuthCode,
  disconnect,
  verifyWebhook,
} from "./github/index.js";

const SEVERITY_ORDER = ["critical", "high", "medium", "low"];
const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);
const httpError = (status, message) =>
  Object.assign(new Error(message), { status });

const byNewest = (a, b) =>
  (b.startedAt ?? b.createdAt ?? "").localeCompare(
    a.startedAt ?? a.createdAt ?? "",
  );

async function latestScan(scanId) {
  if (scanId) return store.get("scans", scanId);
  const scans = (await store.find("scans")).sort(byNewest);
  return scans.find((s) => s.status === "running") ?? scans[0] ?? null;
}

/* ---------- persisted settings ---------- */

const DEFAULTS = {
  notifications: {
    email: true,
    critical: true,
    failedVerification: true,
    scanComplete: false,
  },
  triggers: {
    repoUrl: "",
    liveUrl: "",
    scanOnPush: true,
    scanOnPr: true,
    draftPrs: true,
  },
};

export async function loadSettings() {
  const g = await store.get("settings", "guardrails");
  if (g) Object.assign(config.guardrails, g.values);
}

async function readSetting(id, fallback) {
  return { ...fallback, ...((await store.get("settings", id))?.values ?? {}) };
}
async function writeSetting(id, values) {
  if (await store.get("settings", id))
    await store.update("settings", id, { values });
  else await store.insert("settings", { id, values });
  return values;
}

const GuardrailsInput = z.object({
  respectRobots: z.boolean(),
  blockDestructive: z.boolean(),
  maxRequestsPerMinute: z.number().int().min(1).max(600),
  maxRetries: z.number().int().min(1).max(3),
});
const LoginInput = z.object({
  email: z
    .string()
    .trim()
    .email()
    .max(254)
    .transform((email) => email.toLowerCase()),
  password: z.string().min(1).max(128),
});
const SignupInput = z.object({
  email: z
    .string()
    .trim()
    .email()
    .max(254)
    .transform((email) => email.toLowerCase()),
  password: z.string().min(8).max(128),
});
const NotificationsInput = z.object({
  email: z.boolean(),
  critical: z.boolean(),
  failedVerification: z.boolean(),
  scanComplete: z.boolean(),
});
const TriggersInput = z.object({
  repoUrl: z.string(),
  liveUrl: z.string(),
  scanOnPush: z.boolean(),
  scanOnPr: z.boolean(),
  draftPrs: z.boolean(),
});

/* ---------- route -> source mapping (GitHub panel) ---------- */

async function mapRoutes(scan) {
  if (!scan) return [];
  const bugs = await store.find("bugs", { scanId: scan.id });
  const files =
    scan.repoDir && fs.existsSync(scan.repoDir) ? listFiles(scan.repoDir) : [];
  const out = new Map();
  for (const page of scan.pagesVisited ?? []) {
    const pathname = (() => {
      try {
        return new URL(page).pathname || "/";
      } catch {
        return page;
      }
    })();
    const hit = bugs.find(
      (b) =>
        b.page === pathname &&
        b.location &&
        b.location.method !== "static-analysis",
    );
    const base =
      pathname === "/"
        ? "index"
        : pathname
            .split("/")
            .filter(Boolean)[0]
            .replace(/\.\w+$/, "");
    const guess = files.find((f) =>
      new RegExp(`(^|/)${base}\\.(jsx?|tsx?|html|vue|svelte)$`, "i").test(f),
    );
    out.set(pathname, {
      route: pathname,
      file: guess ?? hit?.location?.file ?? null,
      bugs: bugs.filter((b) => b.page === pathname).length,
    });
  }
  return [...out.values()];
}

/* ---------- webhook (mounted by server.js with a raw body) ---------- */

export const webhookHandler = wrap(async (req, res) => {
  if (!verifyWebhook(req.body, req.headers["x-hub-signature-256"]))
    return res.status(401).json({ error: "Invalid signature" });
  const event = req.headers["x-github-event"];
  if (event === "ping") return res.json({ ok: true });
  const payload = JSON.parse(req.body.toString("utf8"));
  const triggers = await readSetting("triggers", DEFAULTS.triggers);
  const repoUrl = payload.repository?.html_url;
  if (
    !repoUrl ||
    (triggers.repoUrl && triggers.repoUrl.replace(/\.git$/, "") !== repoUrl)
  )
    return res.json({ ignored: "repository not connected" });

  let trigger = null;
  if (event === "push" && triggers.scanOnPush) {
    const branch = String(payload.ref ?? "").replace("refs/heads/", "");
    if (!branch.startsWith("causix/")) trigger = `push to ${branch}`; // never re-scan our own fix branches
  } else if (
    event === "pull_request" &&
    triggers.scanOnPr &&
    ["opened", "synchronize", "reopened"].includes(payload.action)
  ) {
    if (!String(payload.pull_request?.head?.ref ?? "").startsWith("causix/"))
      trigger = `pull request #${payload.number}`;
  }
  if (!trigger) return res.json({ ignored: "no matching trigger" });
  const scan = await startScan(
    {
      repoUrl,
      liveUrl: triggers.liveUrl || "",
      autoPr: triggers.draftPrs,
      trigger,
    },
    { uid: "github-webhook" },
  );
  res.status(202).json({ scanId: scan.id });
});

/* ---------- router ---------- */

const oauthStates = new Set();

export function createApi({ local = false } = {}) {
  const r = express.Router();

  r.post(
    "/auth/signup",
    wrap(async (req, res) => {
      const { email, password } = SignupInput.parse(req.body);
      const user = await createLocalUser(email, password);
      res.status(201).json({ user, token: await createLocalToken(user) });
    }),
  );
  r.post(
    "/auth/login",
    wrap(async (req, res) => {
      const { email, password } = LoginInput.parse(req.body);
      const user = await authenticateLocalUser(email, password);
      res.json({ user, token: await createLocalToken(user) });
    }),
  );

  // GitHub OAuth redirect comes from the browser without our bearer token, so it is registered before auth.
  r.get(
    "/github/callback",
    wrap(async (req, res) => {
      const { code, state } = req.query;
      if (!oauthStates.delete(state))
        return res
          .status(400)
          .send(
            "Invalid or expired OAuth state. Start the connection again from Causix.",
          );
      try {
        await exchangeOAuthCode(code);
        res.redirect(
          `${config.clientOrigin.split(",")[0]}/${local ? "settings" : "github"}?connected=1`,
        );
      } catch (err) {
        res.redirect(
          `${config.clientOrigin.split(",")[0]}/${local ? "settings" : "github"}?error=${encodeURIComponent(err.message)}`,
        );
      }
    }),
  );

  r.use(
    local
      ? (req, _res, next) => {
          req.user ||= { uid: "local", name: "Local workspace" };
          next();
        }
      : requireAuth,
  );
  if (local)
    r.use((req, res, next) => {
      if (
        req.method === "PUT" &&
        req.path === "/settings" &&
        req.body?.guardrails &&
        (!req.body.guardrails.blockDestructive ||
          !req.body.guardrails.respectRobots)
      )
        return res
          .status(400)
          .json({
            error:
              "Read-only requests and robots.txt protection stay enabled in the local workspace.",
          });
      next();
    });
  r.get("/auth/me", (req, res) => res.json({ user: req.user }));

  /* dashboard */
  r.get(
    "/dashboard",
    wrap(async (req, res) => {
      const scans = (await store.find("scans")).sort(byNewest);
      const latest =
        scans.find((s) => s.status === "running") ??
        scans.find((s) => s.status === "completed") ??
        scans[0] ??
        null;
      const bugs = latest
        ? await store.find("bugs", { scanId: latest.id })
        : [];
      const patches = latest
        ? await store.find("patches", { scanId: latest.id })
        : [];
      const trend = scans
        .filter((s) => s.status === "completed" && s.counts)
        .slice(0, 8)
        .reverse()
        .map((s) => ({
          id: s.id,
          number: s.number,
          ...s.counts.bySeverity,
          total: s.counts.total,
        }));
      const activity = [
        ...patches
          .filter((p) =>
            ["verified", "failed", "needs-review"].includes(p.status),
          )
          .map((p) => ({
            kind:
              p.status === "verified"
                ? "fixed"
                : p.status === "failed"
                  ? "failed"
                  : "review",
            text: p.title,
            key: p.bugKey,
            time: p.attempts.at(-1)?.at ?? p.createdAt,
          })),
        ...bugs.map((b) => ({
          kind: "found",
          text: b.title,
          key: b.key,
          time: b.detectedAt,
        })),
      ]
        .sort((a, b) => b.time.localeCompare(a.time))
        .slice(0, 8);
      const allVerified = (await store.find("patches")).filter(
        (p) => p.status === "verified",
      ).length;
      res.json({
        scanCount: scans.length,
        latest,
        counts: countBugs(bugs),
        allVerified,
        trend,
        activity,
        running: scans.find((s) => s.status === "running") ?? null,
      });
    }),
  );

  /* scans */
  r.post(
    "/scans",
    wrap(async (req, res) =>
      res.status(202).json(await startScan(req.body, req.user)),
    ),
  );
  r.get(
    "/scans",
    wrap(async (req, res) => {
      const scans = (
        await store.find("scans", { status: req.query.status || undefined })
      ).sort(byNewest);
      res.json(scans.map(({ repoDir, baselineDir, baseSha, ...s }) => s));
    }),
  );
  r.get(
    "/scans/:id",
    wrap(async (req, res) => {
      const scan = await store.get("scans", req.params.id);
      if (!scan) throw httpError(404, "Scan not found");
      const { repoDir, baselineDir, ...safe } = scan;
      res.json(safe);
    }),
  );
  r.get("/scans/:id/events", (req, res) => res.json(getHistory(req.params.id)));
  r.post(
    "/scans/:id/cancel",
    wrap(async (req, res) => {
      await cancelScan(req.params.id);
      res.json({ ok: true });
    }),
  );

  /* bugs */
  r.get(
    "/bugs",
    wrap(async (req, res) => {
      const { scanId, severity, type, source, status, page, q } = req.query;
      const scan = scanId === "all" ? null : await latestScan(scanId);
      let bugs = await store.find(
        "bugs",
        scanId === "all" ? {} : { scanId: scan?.id ?? "none" },
      );
      const eq = (field, v) => v && (bugs = bugs.filter((b) => b[field] === v));
      eq("severity", severity);
      eq("type", type);
      eq("source", source);
      eq("status", status);
      eq("page", page);
      if (q) {
        const needle = String(q).toLowerCase();
        bugs = bugs.filter((b) =>
          [b.key, b.title, b.description, b.page, b.location?.file].some((x) =>
            x?.toLowerCase().includes(needle),
          ),
        );
      }
      bugs.sort(
        (a, b) =>
          SEVERITY_ORDER.indexOf(a.severity) -
            SEVERITY_ORDER.indexOf(b.severity) ||
          b.detectedAt.localeCompare(a.detectedAt),
      );
      res.json({
        scan: scan && { id: scan.id, number: scan.number, status: scan.status },
        bugs,
      });
    }),
  );
  r.get(
    "/bugs/:id",
    wrap(async (req, res) => {
      const bug = await store.get("bugs", req.params.id);
      if (!bug) throw httpError(404, "Bug not found");
      res.json({
        bug,
        patch: await store.get("patches", `patch_${bug.id}`),
        scan: await store
          .get("scans", bug.scanId)
          .then((s) => s && { id: s.id, number: s.number, repoUrl: s.repoUrl }),
      });
    }),
  );
  r.patch(
    "/bugs/:id",
    wrap(async (req, res) => {
      const { status } = z
        .object({ status: z.enum(["ignored", "open"]) })
        .parse(req.body);
      const bug = await store.update("bugs", req.params.id, { status });
      if (!bug) throw httpError(404, "Bug not found");
      res.json(bug);
    }),
  );
  r.post(
    "/bugs/:id/fix",
    wrap(async (req, res) => res.status(202).json(await fixBug(req.params.id))),
  );
  r.get(
    "/bugs/:id/report",
    wrap(async (req, res) => {
      const bug = await store.get("bugs", req.params.id);
      if (!bug) throw httpError(404, "Bug not found");
      const patch = await store.get("patches", `patch_${bug.id}`);
      const scan = await store.get("scans", bug.scanId);
      if (req.query.format === "json")
        return res.json({
          bug,
          patch,
          scan: scan && { number: scan.number, repoUrl: scan.repoUrl },
        });
      let screenshotDataUri = null;
      if (bug.screenshot) {
        const file = path.join(config.dataDir, bug.screenshot);
        if (file.startsWith(config.dataDir) && fs.existsSync(file))
          screenshotDataUri = `data:image/png;base64,${fs.readFileSync(file).toString("base64")}`;
      }
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${bug.key}.html"`,
      );
      res.send(renderBugReport({ bug, scan, patch, screenshotDataUri }));
    }),
  );

  /* patches */
  r.get(
    "/patches",
    wrap(async (req, res) => {
      const scan = await latestScan(req.query.scanId);
      const patches = scan
        ? await store.find("patches", { scanId: scan.id })
        : [];
      res.json({
        scan: scan && { id: scan.id, number: scan.number },
        patches: patches.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      });
    }),
  );
  r.get(
    "/patches/:id",
    wrap(async (req, res) => {
      const p = await store.get("patches", req.params.id);
      if (!p) throw httpError(404, "Patch not found");
      res.json(p);
    }),
  );
  r.get(
    "/patches/:id/diff",
    wrap(async (req, res) => {
      const p = await store.get("patches", req.params.id);
      if (!p?.diff) throw httpError(404, "No diff available");
      res.setHeader("Content-Type", "text/x-diff; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${p.bugKey}.patch"`,
      );
      res.send(p.diff);
    }),
  );

  /* regression + history */
  r.get(
    "/regression",
    wrap(async (req, res) => {
      const completed = (await store.find("scans"))
        .filter((s) => s.status === "completed")
        .sort(byNewest);
      const scan = req.query.scanId
        ? await store.get("scans", req.query.scanId)
        : completed[0];
      if (!scan)
        return res.json({
          scan: null,
          previous: null,
          new: [],
          resolved: [],
          recurring: [],
          scans: [],
        });
      const reg = scan.regression ?? (await computeRegression(scan));
      const prev = reg ? await store.get("scans", reg.previousScanId) : null;
      res.json({
        scan: { id: scan.id, number: scan.number },
        previous: prev && { id: prev.id, number: prev.number },
        new: reg?.new ?? [],
        resolved: reg?.resolved ?? [],
        recurring: reg?.recurring ?? [],
        scans: completed.map((s) => ({ id: s.id, number: s.number })),
      });
    }),
  );
  r.get(
    "/history",
    wrap(async (req, res) => {
      const scans = (await store.find("scans")).sort(byNewest);
      res.json(
        scans.map((s) => ({
          id: s.id,
          number: s.number,
          repoUrl: s.repoUrl,
          trigger: s.trigger,
          status: s.status,
          startedAt: s.startedAt,
          finishedAt: s.finishedAt,
          counts: s.counts,
          error: s.error,
          durationMs: s.finishedAt
            ? new Date(s.finishedAt) - new Date(s.startedAt)
            : null,
        })),
      );
    }),
  );

  /* settings */
  r.get(
    "/settings",
    wrap(async (req, res) => {
      res.json({
        guardrails: config.guardrails,
        notifications: await readSetting(
          "notifications",
          DEFAULTS.notifications,
        ),
        llm: {
          providers: config.llmProviders,
          gemini: Boolean(config.geminiKey),
          groq: Boolean(config.groqKey),
        },
        auth: { enabled: authEnabled, user: req.user },
        sandbox: {
          verifyMode: config.verifyMode,
          docker: await dockerAvailable(),
        },
      });
    }),
  );
  r.put(
    "/settings",
    wrap(async (req, res) => {
      const body = z
        .object({
          guardrails: GuardrailsInput.optional(),
          notifications: NotificationsInput.optional(),
        })
        .parse(req.body);
      if (body.guardrails) {
        Object.assign(config.guardrails, body.guardrails);
        await writeSetting("guardrails", body.guardrails);
      }
      if (body.notifications)
        await writeSetting("notifications", body.notifications);
      res.json({ ok: true });
    }),
  );

  /* GitHub */
  r.get(
    "/github/status",
    wrap(async (req, res) => res.json(await githubStatus())),
  );
  r.get(
    "/github/oauth/url",
    wrap(async (req, res) => {
      if (!config.githubClientId)
        throw httpError(
          400,
          "GitHub OAuth is not configured. Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET, or set GITHUB_TOKEN to use a personal access token.",
        );
      const state = crypto.randomBytes(16).toString("hex");
      oauthStates.add(state);
      setTimeout(() => oauthStates.delete(state), 10 * 60 * 1000);
      res.json({ url: oauthUrl(state) });
    }),
  );
  r.post(
    "/github/disconnect",
    wrap(async (req, res) => {
      await disconnect();
      res.json({ ok: true });
    }),
  );
  r.get(
    "/github/routes",
    wrap(async (req, res) => {
      const scan = await latestScan(req.query.scanId);
      res.json({
        scan: scan && {
          id: scan.id,
          number: scan.number,
          repoUrl: scan.repoUrl,
        },
        routes: await mapRoutes(scan),
      });
    }),
  );
  r.get(
    "/github/triggers",
    wrap(async (req, res) =>
      res.json({
        ...(await readSetting("triggers", DEFAULTS.triggers)),
        webhookUrl: "/api/github/webhook",
        webhookSecretSet: Boolean(config.githubWebhookSecret),
      }),
    ),
  );
  r.put(
    "/github/triggers",
    wrap(async (req, res) =>
      res.json(await writeSetting("triggers", TriggersInput.parse(req.body))),
    ),
  );

  /* chat */
  r.post(
    "/chat",
    wrap(async (req, res) => {
      const body = z
        .object({
          message: z.string().max(2000).default(""),
          scanId: z.string().optional(),
          snippet: z.string().max(8000).optional(),
        })
        .parse(req.body);
      res.json(await answer(body));
    }),
  );

  return r;
}
