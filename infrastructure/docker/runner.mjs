// Trusted preview entry point; repository scripts run only inside this container.
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { spawnSync } from "node:child_process";

const adapter = process.argv[2];
fs.cpSync("/src", "/app", {
  recursive: true,
  filter: (p) =>
    !fs.lstatSync(p).isSymbolicLink() &&
    ![".git", "node_modules", "dist", "build", ".env", ".npmrc"].includes(
      path.basename(p),
    ),
});
if (adapter === "vite") {
  for (const args of [
    ["ci", "--ignore-scripts", "--include=dev", "--no-audit", "--no-fund"],
    ["run", "build", "--", "--sourcemap"],
  ]) {
    const result = spawnSync("npm", args, {
      cwd: "/app",
      env: {
        PATH: process.env.PATH,
        HOME: "/tmp",
        CI: "true",
        npm_config_cache: "/tmp/npm-cache",
      },
      stdio: "inherit",
      timeout: args[0] === "ci" ? 180000 : 120000,
    });
    if (result.status !== 0) process.exit(result.status || 1);
  }
  if (!fs.existsSync("/app/dist/index.html"))
    throw new Error("Supported Vite projects must build to dist/index.html.");
}
const root =
  adapter === "vite"
    ? "/app/dist"
    : fs.existsSync("/app/public/index.html")
      ? "/app/public"
      : "/app";
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
  ".txt": "text/plain",
  ".map": "application/json",
  ".woff2": "font/woff2",
  ".webp": "image/webp",
};
http
  .createServer((req, res) => {
    if (!["GET", "HEAD"].includes(req.method)) {
      res.writeHead(405);
      return res.end();
    }
    let pathname;
    try {
      pathname = decodeURIComponent(
        new URL(req.url, "http://preview").pathname,
      );
    } catch {
      res.writeHead(400);
      return res.end();
    }
    if (pathname.split("/").some((p) => p.startsWith(".") && p !== "")) {
      res.writeHead(404);
      return res.end();
    }
    if (pathname.endsWith("/")) pathname += "index.html";
    const bases =
      adapter === "static" && pathname.startsWith("/src/")
        ? [root, "/app"]
        : [root];
    let file;
    for (const base of bases) {
      const candidate = path.resolve(base, "." + pathname);
      if (
        candidate.startsWith(base + "/") &&
        fs.existsSync(candidate) &&
        fs.lstatSync(candidate).isFile()
      ) {
        file = candidate;
        break;
      }
    }
    if (
      !file &&
      adapter === "vite" &&
      !path.extname(pathname) &&
      !pathname.startsWith("/api/")
    )
      file = root + "/index.html";
    if (!file) {
      res.writeHead(404, { "Content-Type": "application/json" });
      return res.end(
        JSON.stringify({
          error:
            "No frontend asset at this path. Target backends are not started.",
        }),
      );
    }
    res.writeHead(200, {
      "Content-Type": types[path.extname(file)] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(file).pipe(res);
  })
  .listen(3000, "0.0.0.0", () => console.log("CAUSIX_READY"));
