import crypto from "node:crypto";
import { unzipSync, strFromU8 } from "fflate";

const WORKFLOW = "causix-scan.yml";
const SESSION_AGE = 12 * 60 * 60;
const error = (status, message) =>
  Object.assign(new Error(message), { status });
const equal = (a, b) =>
  crypto.timingSafeEqual(
    crypto.createHash("sha256").update(a).digest(),
    crypto.createHash("sha256").update(b).digest(),
  );

export function repoSlug(value) {
  const cleaned = String(value || "")
    .trim()
    .replace(/^https:\/\/github\.com\//i, "")
    .replace(/\.git\/?$/, "")
    .replace(/\/$/, "");
  if (
    !/^[a-z\d_.-]+\/[a-z\d_.-]+$/i.test(cleaned) ||
    cleaned.split("/").some((p) => p === "." || p === "..")
  )
    throw error(400, "Use a GitHub repository in owner/repository format.");
  return cleaned;
}

export function settings(env = process.env) {
  const missing = [
    "GITHUB_TOKEN",
    "CAUSIX_GITHUB_REPO",
    "CAUSIX_ACCESS_PASSWORD",
  ].filter((k) => !env[k]);
  let repository = null;
  try {
    repository = repoSlug(env.CAUSIX_GITHUB_REPO);
  } catch {
    if (!missing.includes("CAUSIX_GITHUB_REPO"))
      missing.push("CAUSIX_GITHUB_REPO");
  }
  const allowedRepos = (env.CAUSIX_ALLOWED_REPOS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .flatMap((s) => {
      try {
        return [repoSlug(s)];
      } catch {
        return [];
      }
    });
  return {
    configured: !missing.length,
    missing,
    repository,
    allowedRepos,
    ref: env.CAUSIX_GITHUB_REF || "main",
    token: env.GITHUB_TOKEN || "",
    password: env.CAUSIX_ACCESS_PASSWORD || "",
  };
}

function signature(payload, cfg) {
  return crypto
    .createHmac("sha256", `${cfg.token}:${cfg.password}`)
    .update(payload)
    .digest("hex");
}
export function makeSession(cfg, now = Date.now()) {
  const stamp = String(Math.floor(now / 1000));
  return `${stamp}.${signature(stamp, cfg)}`;
}
export function hasSession(req, cfg, now = Date.now()) {
  if (!cfg.configured) return false;
  const cookie =
    String(req.headers.cookie || "")
      .split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith("causix_session="))
      ?.slice(15) || "";
  const [stamp, sig] = cookie.split(".");
  const age = Math.floor(now / 1000) - Number(stamp);
  return (
    /^\d+$/.test(stamp || "") &&
    age >= 0 &&
    age < SESSION_AGE &&
    Boolean(sig) &&
    equal(sig, signature(stamp, cfg))
  );
}

export function validateScan(input, cfg) {
  const repository =
    input.repository === "sample" ? "sample" : repoSlug(input.repository);
  if (
    repository !== "sample" &&
    !cfg.allowedRepos.some((s) => s.toLowerCase() === repository.toLowerCase())
  )
    throw error(
      400,
      "This repository is not enabled. Add it to CAUSIX_ALLOWED_REPOS in Vercel first.",
    );
  const adapter = input.adapter || "static";
  if (!["static", "vite"].includes(adapter))
    throw error(400, "Supported project types are static and Vite.");
  const directory = String(input.directory || "").trim();
  if (
    directory &&
    (!/^[\w./-]+$/.test(directory) ||
      directory.startsWith("/") ||
      directory.split("/").some((p) => p === ".." || p.startsWith(".")))
  )
    throw error(
      400,
      "Project directory must be a relative folder without hidden or parent directories.",
    );
  const maxPages = Number(input.maxPages ?? 5);
  if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > 10)
    throw error(400, "Choose between 1 and 10 pages.");
  return {
    repository,
    adapter: repository === "sample" ? "static" : adapter,
    directory: repository === "sample" ? "" : directory,
    maxPages,
  };
}

export function decodeReport(bytes) {
  if (bytes.length > 5 * 1024 * 1024)
    throw error(502, "Report archive is too large.");
  const files = unzipSync(bytes, {
    filter: (f) =>
      f.name === "report.json" && f.originalSize <= 4 * 1024 * 1024,
  });
  if (!files["report.json"])
    throw error(502, "The scan artifact does not contain a valid report.");
  let report;
  try {
    report = JSON.parse(strFromU8(files["report.json"]));
  } catch {
    throw error(502, "The scan report is not valid JSON.");
  }
  if (
    report.version !== 1 ||
    !Array.isArray(report.bugs) ||
    !Array.isArray(report.patches)
  )
    throw error(502, "Unsupported scan report format.");
  return report;
}

async function readArchive(response) {
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 5 * 1024 * 1024) {
        await reader.cancel();
        throw error(502, "Report archive is too large.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

const slimRun = (run) => ({
  id: run.id,
  number: run.run_number,
  title: run.display_title,
  status: run.status,
  conclusion: run.conclusion,
  createdAt: run.created_at,
  updatedAt: run.updated_at,
  url: run.html_url,
  repository: run.display_title?.split(" | ")[1] || "Unknown project",
});

export function createHandler({ env = process.env, fetcher = fetch } = {}) {
  return async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const cfg = settings(env);
    // Leave headroom within the 30-second Vercel function budget, including
    // the signed artifact download and report decoding.
    const deadline = AbortSignal.timeout(24000);
    const json = (status, body) => res.status(status).json(body);
    const api = async (route, method = "GET", body) => {
      const response = await fetcher(
        `https://api.github.com/repos/${cfg.repository}${route}`,
        {
          method,
          headers: {
            Authorization: `Bearer ${cfg.token}`,
            Accept: "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "Causix",
            ...(body ? { "Content-Type": "application/json" } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
          signal: AbortSignal.any([deadline, AbortSignal.timeout(12000)]),
          redirect: "manual",
        },
      );
      if (!response.ok) {
        if (response.status === 404)
          throw error(
            502,
            "GitHub could not find the workflow or report. Check the repository, default branch, token access, and artifact retention.",
          );
        if (response.status === 403 || response.status === 429)
          throw error(
            503,
            "GitHub access was denied or its rate limit was reached. Check token permissions or try again later.",
          );
        if (response.status === 401)
          throw error(502, "The server’s GitHub token is invalid or expired.");
        throw error(
          502,
          `GitHub request failed (${response.status}). Check the workflow configuration.`,
        );
      }
      return response.status === 204 ? null : response.json();
    };
    try {
      const url = new URL(req.url, "http://localhost");
      const rawPath =
        req.query?.path ||
        url.searchParams.get("path") ||
        url.pathname.replace(/^\/api\/?/, "");
      const route = (
        Array.isArray(rawPath) ? rawPath.join("/") : rawPath
      ).replace(/^\/+|\/+$/g, "");
      const method = req.method || "GET";
      if (!["GET", "POST"].includes(method)) {
        res.setHeader("Allow", "GET, POST");
        throw error(405, "Method not allowed.");
      }
      if (method === "POST") {
        const origin = req.headers.origin;
        const host = req.headers["x-forwarded-host"] || req.headers.host;
        if (origin && new URL(origin).host !== host)
          throw error(403, "Cross-origin requests are not allowed.");
      }
      if (method === "GET" && route === "config")
        return json(200, {
          configured: cfg.configured,
          missing: cfg.missing,
          authenticated: hasSession(req, cfg),
          repository: hasSession(req, cfg) ? cfg.repository : null,
          allowedRepos: hasSession(req, cfg) ? cfg.allowedRepos : [],
          maxPages: 10,
        });
      let body = req.body || {};
      if (typeof body === "string") {
        try {
          body = JSON.parse(body);
        } catch {
          throw error(400, "Invalid JSON body.");
        }
      }
      if (method === "POST" && route === "session") {
        if (!cfg.configured)
          throw error(503, "Finish the Vercel environment setup first.");
        if (
          typeof body.password !== "string" ||
          !equal(body.password, cfg.password)
        )
          throw error(401, "Incorrect workspace password.");
        res.setHeader(
          "Set-Cookie",
          `causix_session=${makeSession(cfg)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_AGE}${env.VERCEL ? "; Secure" : ""}`,
        );
        return json(200, { ok: true });
      }
      if (method === "POST" && route === "logout") {
        res.setHeader(
          "Set-Cookie",
          "causix_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0",
        );
        return json(200, { ok: true });
      }
      if (!cfg.configured)
        throw error(
          503,
          "Cloud scanning is not configured. Open Deployment to see the setup steps.",
        );
      if (!hasSession(req, cfg))
        throw error(401, "Unlock the workspace to access scans.");
      if (route === "runs" && method === "GET") {
        const result = await api(
          `/actions/workflows/${WORKFLOW}/runs?per_page=30&event=workflow_dispatch`,
        );
        return json(200, { runs: result.workflow_runs.map(slimRun) });
      }
      if (route === "runs" && method === "POST") {
        const scan = validateScan(body, cfg);
        const active = await api(
          `/actions/workflows/${WORKFLOW}/runs?per_page=20&event=workflow_dispatch`,
        );
        if (active.workflow_runs.some((r) => r.status !== "completed"))
          throw error(
            409,
            "A scan is already queued or running. Wait for it to finish or cancel it.",
          );
        const requestId = crypto.randomUUID().slice(0, 8);
        const result = await api(
          `/actions/workflows/${WORKFLOW}/dispatches`,
          "POST",
          {
            ref: cfg.ref,
            inputs: {
              repository: scan.repository,
              adapter: scan.adapter,
              directory: scan.directory,
              max_pages: String(scan.maxPages),
              request_id: requestId,
            },
          },
        );
        return json(202, {
          requestId,
          runId: result?.workflow_run_id || null,
          message:
            "Scan requested. GitHub may take a few seconds to queue the run.",
        });
      }
      const match = route.match(/^runs\/(\d+)(?:\/(report|cancel))?$/);
      if (match) {
        const [, id, action] = match;
        const run = await api(`/actions/runs/${id}`);
        if (run.path?.split("@")[0] !== `.github/workflows/${WORKFLOW}`)
          throw error(404, "This run is not a Causix scan.");
        if (method === "POST" && action === "cancel") {
          await api(`/actions/runs/${id}/cancel`, "POST");
          return json(202, { ok: true });
        }
        if (method !== "GET") throw error(405, "Method not allowed.");
        if (!action) return json(200, { run: slimRun(run) });
        if (action !== "report") throw error(404, "Not found.");
        const artifacts = await api(`/actions/runs/${id}/artifacts`);
        const artifact = artifacts.artifacts.find(
          (a) => a.name === `causix-report-${id}` && !a.expired,
        );
        if (!artifact) {
          if (run.status !== "completed") return json(202, { pending: true });
          throw error(
            404,
            "No report is available. The job may have failed before scanning, or its 14-day artifact retention has expired. Open the GitHub logs for details.",
          );
        }
        const archive = await fetcher(
          `https://api.github.com/repos/${cfg.repository}/actions/artifacts/${artifact.id}/zip`,
          {
            headers: {
              Authorization: `Bearer ${cfg.token}`,
              "User-Agent": "Causix",
              "X-GitHub-Api-Version": "2022-11-28",
            },
            redirect: "manual",
            signal: AbortSignal.any([deadline, AbortSignal.timeout(10000)]),
          },
        );
        const location = archive.headers.get("location");
        if (
          archive.status !== 302 ||
          !location ||
          new URL(location).protocol !== "https:"
        )
          throw error(502, "GitHub did not return a report download.");
        // Signed artifact URL: deliberately do not forward the GitHub token.
        const download = await fetcher(location, {
          signal: AbortSignal.any([deadline, AbortSignal.timeout(12000)]),
        });
        if (!download.ok)
          throw error(502, "Could not download the scan report.");
        if (
          Number(download.headers.get("content-length") || 0) >
          5 * 1024 * 1024
        )
          throw error(502, "Report archive is too large.");
        return json(200, {
          report: decodeReport(await readArchive(download)),
        });
      }
      throw error(404, "Endpoint not found.");
    } catch (err) {
      if (deadline.aborted || err.name === "TimeoutError")
        return json(504, {
          error: "GitHub took too long to respond. Please try again.",
        });
      return json(err.status || 500, {
        error: err.status
          ? err.message
          : "The request could not be completed. Please try again.",
      });
    }
  };
}

export default createHandler();
