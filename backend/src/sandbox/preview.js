// Sandbox: starts a preview of a (possibly untrusted) repository so agents can test it.
//  - docker: the repo runs inside a locked-down container (no caps, memory/CPU/pid limits, loopback-only port).
//  - static: no code from the repo is executed; HTML/CSS/JS files are served by a tiny built-in file server.
// VERIFY_MODE=auto picks docker when the daemon is reachable, otherwise static.
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { execFile } from "node:child_process";
import { config } from "../config.js";

const run = (cmd, args, opts = {}) => new Promise((resolve, reject) => execFile(cmd, args, { timeout: 180000, maxBuffer: 8 * 1024 * 1024, ...opts }, (e, out, err) => (e ? reject(new Error((err || e.message).trim().split("\n").pop())) : resolve(out.trim()))));

let dockerOk;
export async function dockerAvailable() {
  if (dockerOk === undefined) dockerOk = await run("docker", ["info", "--format", "{{.ServerVersion}}"], { timeout: 4000 }).then(() => true, () => false);
  return dockerOk;
}

const TYPES = { ".html": "text/html", ".htm": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".ico": "image/x-icon", ".txt": "text/plain", ".map": "application/json", ".webp": "image/webp" };

const SKIP = new Set(["node_modules", ".git", "dist", "build", ".next", "coverage"]);

/** index.html files found up to 3 folders deep (repo-relative, forward slashes). */
function findIndexPages(dir, rel = "", depth = 0) {
  const out = [];
  if (depth > 3) return out;
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    if (SKIP.has(e.name) || e.name.startsWith(".")) continue;
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...findIndexPages(dir, r, depth + 1));
    else if (e.name.toLowerCase() === "index.html") out.push(r);
  }
  return out.sort();
}

/** The folder that holds the site: public/, dist/, build/ or the repo root. null when there is no root-level site. */
function webRoot(dir) {
  for (const sub of ["public", "dist", "build", "."]) if (fs.existsSync(path.join(dir, sub, "index.html"))) return path.join(dir, sub);
  return null;
}

function startStatic(dir) {
  const root = webRoot(dir) ?? dir;
  // A repo without a root site (for example a folder of small projects) gets a generated home page linking to every
  // index.html inside it, so the Explorer crawls them all.
  const pages = webRoot(dir) ? [] : findIndexPages(dir);
  if (!webRoot(dir) && pages.length === 0) {
    throw new Error("This repository has no index.html, so there is nothing the static preview can show. It looks like an app that needs a build or server: install Docker Desktop (the sandbox will then build and run it), or give a Live URL.");
  }
  const home = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Repository pages</title></head><body><h1>Pages in this repository</h1><ul>${pages.map((p) => `<li><a href="/${encodeURI(p)}">${p}</a></li>`).join("")}</ul></body></html>`;
  const within = (base, p) => {
    const full = path.resolve(base, `.${p}`);
    return full === base || full.startsWith(base + path.sep) ? full : null;
  };
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url ?? "/").split("?")[0]);
    if (p === "/" && pages.length) { res.writeHead(200, { "content-type": "text/html" }); return res.end(home); }
    if (p.endsWith("/")) p += "index.html";
    for (const base of [root, dir]) {
      const full = within(base, p);
      if (full && fs.existsSync(full) && fs.statSync(full).isFile()) {
        res.writeHead(200, { "content-type": TYPES[path.extname(full).toLowerCase()] ?? "application/octet-stream" });
        return fs.createReadStream(full).pipe(res);
      }
    }
    // The static preview has no backend. API calls get a JSON 404 so front-end code that parses JSON behaves like it would on an error response.
    const api = p.startsWith("/api/");
    res.writeHead(404, { "content-type": api ? "application/json" : "text/plain" });
    res.end(api ? JSON.stringify({ error: "API not available in the static preview" }) : "Not found");
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve({ url: `http://127.0.0.1:${server.address().port}`, mode: "static", stop: () => new Promise((r) => server.close(() => r())) }));
  });
}

async function waitFor(url, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { await fetch(url, { signal: AbortSignal.timeout(2000) }); return true; } catch { await new Promise((r) => setTimeout(r, 1000)); }
  }
  return false;
}

async function startDocker(dir, name) {
  const id = `causix-${name}-${Date.now().toString(36)}`.replace(/[^a-zA-Z0-9_.-]/g, "-").slice(0, 60);
  const hardening = ["--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--memory", "512m", "--cpus", "1", "--pids-limit", "256"];
  let image = "node:20-alpine";
  let port = 3000;
  let cmd = ["sh", "-c", "cp -r /src /app && cd /app && npm install --no-audit --no-fund --ignore-scripts >/dev/null 2>&1; PORT=3000 npm start"];
  let mount = ["-v", `${dir}:/src:ro`];
  if (fs.existsSync(path.join(dir, "Dockerfile"))) {
    image = `${id}-img`;
    await run("docker", ["build", "-t", image, dir], { timeout: 600000 });
    port = Number(fs.readFileSync(path.join(dir, "Dockerfile"), "utf8").match(/^EXPOSE\s+(\d+)/m)?.[1] ?? 3000);
    cmd = [];
    mount = [];
  } else if (!fs.existsSync(path.join(dir, "package.json"))) {
    throw new Error("No Dockerfile or package.json to run in the sandbox.");
  }
  await run("docker", ["run", "-d", "--name", id, ...hardening, ...mount, "-p", `127.0.0.1::${port}`, image, ...cmd]);
  const stop = () => run("docker", ["rm", "-f", id]).then(() => {}, () => {});
  try {
    const mapped = (await run("docker", ["port", id, String(port)])).split("\n")[0].split(":").pop();
    const url = `http://127.0.0.1:${mapped}`;
    if (!(await waitFor(url, 120000))) throw new Error("The app did not start within 2 minutes inside the sandbox.");
    return { url, mode: "docker", stop };
  } catch (err) {
    await stop();
    throw err;
  }
}

/** startPreview({ dir, name }) -> { url, mode, stop() } */
export async function startPreview({ dir, name = "app" }) {
  const want = config.verifyMode;
  if (want === "static") return startStatic(dir);
  if (await dockerAvailable()) return startDocker(dir, name);
  if (want === "docker") throw new Error("VERIFY_MODE=docker but the Docker daemon is not reachable.");
  return startStatic(dir);
}
