import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import Busboy from "busboy";
import { finished } from "node:stream/promises";
import { config } from "../config.js";
import { store, newId } from "../store.js";
import { git } from "../lib/git.js";

export const PROJECT_LIMITS = {
  files: 2000,
  bytes: 50 * 1024 * 1024,
  fileBytes: 5 * 1024 * 1024,
};
const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
const SKIP = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  ".next",
  ".nuxt",
  ".cache",
  ".turbo",
  "coverage",
  "scan-output",
  ".vercel",
  ".idea",
  "__pycache__",
  ".netrc",
  ".git-credentials",
  "credentials.json",
  "secrets.json",
  "id_rsa",
  "id_ed25519",
]);
export const excluded = (name) =>
  SKIP.has(name) ||
  name.startsWith(".env") ||
  name.startsWith(".npmrc") ||
  name.startsWith(".yarnrc") ||
  /\.(pem|key|p12|pfx|sqlite|sqlite3|db)(?:-(?:wal|shm))?$/i.test(name) ||
  [".ssh", ".aws", ".DS_Store"].includes(name);
const bad = (message, status = 400) =>
  Object.assign(new Error(message), { status });

export function sourceFiles(directory) {
  const files = [];
  let bytes = 0;
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (excluded(entry.name) || entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) {
        const size = fs.statSync(full).size;
        bytes += size;
        files.push({
          path: path.relative(directory, full).split(path.sep).join("/"),
          size,
        });
        if (files.length > PROJECT_LIMITS.files || bytes > PROJECT_LIMITS.bytes)
          throw bad(
            "This project is too large. Choose a frontend folder with at most 2,000 files and 50 MiB, excluding dependencies and build output.",
          );
      }
    }
  }
  walk(directory);
  return { files, bytes };
}

export function inspectProject(sourceDir, directory = "") {
  if (
    directory &&
    (!/^[\w@./-]+$/.test(directory) ||
      directory.startsWith("/") ||
      directory.split("/").some((p) => p === ".." || p.startsWith(".")))
  )
    throw bad(
      "Choose a relative project subdirectory without parent or hidden folders.",
    );
  const source = fs.realpathSync(sourceDir);
  const requested = path.resolve(source, directory || ".");
  if (!fs.existsSync(requested) || !fs.statSync(requested).isDirectory())
    throw bad("The selected project directory does not exist.");
  const project = fs.realpathSync(requested);
  if (project !== source && !project.startsWith(source + path.sep))
    throw bad("Project directory leaves the imported source.");
  const { files, bytes } = sourceFiles(project);
  let pkg;
  try {
    if (fs.existsSync(path.join(project, "package.json")))
      pkg = JSON.parse(
        fs.readFileSync(path.join(project, "package.json"), "utf8"),
      );
  } catch {
    return {
      supported: false,
      reason: "package.json is not valid JSON.",
      candidates: [],
      fileCount: files.length,
      bytes,
    };
  }
  const deps = { ...pkg?.dependencies, ...pkg?.devDependencies };
  const unsupported = [
    "next",
    "nuxt",
    "@nuxt/core",
    "@nestjs/core",
    "express",
    "fastify",
    "koa",
    "@remix-run/node",
    "@sveltejs/kit",
  ].find((name) => deps[name]);
  let adapter = null,
    reason = null;
  if (pkg?.workspaces)
    reason =
      "Workspace roots are not supported. Select a self-contained frontend subdirectory.";
  else if (unsupported)
    reason = `${unsupported} requires server/framework support outside this version. Choose a static or standalone React/Vite frontend.`;
  else if (
    Object.values(deps).some(
      (value) =>
        typeof value !== "string" ||
        /^(workspace:|file:|link:|git\+|git:|github:|ssh:|https?:)/.test(
          value,
        ) ||
        /:\/\/[^/]*@/.test(value),
    )
  )
    reason =
      "Local workspace dependencies and authenticated package sources are not supported.";
  else if (Object.keys(deps).length > 50)
    reason =
      "This package has more than 50 direct dependencies. Choose a smaller frontend for this college-project scanner.";
  else if (deps.vite) {
    if (!pkg.scripts?.build || !/\bvite\s+build\b/.test(pkg.scripts.build))
      reason =
        "Vite projects need a build script using vite build (an optional TypeScript check is supported).";
    else if (!files.some((f) => f.path === "package-lock.json"))
      reason =
        "Commit or include package-lock.json so the sandbox can install reproducible dependencies.";
    else if (fs.existsSync(path.join(project, ".npmrc")))
      reason =
        "Projects requiring custom npm credentials/configuration are not supported.";
    else {
      try {
        const lock = JSON.parse(
          fs.readFileSync(path.join(project, "package-lock.json"), "utf8"),
        );
        if (!lock.packages?.[""] || ![2, 3].includes(lock.lockfileVersion))
          reason =
            "Use a complete npm lockfile version 2 or 3, generated for this independent frontend.";
        else if (Object.keys(lock.packages).length > 501)
          reason =
            "This dependency tree is too large for a focused local scan (maximum 500 locked packages). Choose a smaller frontend.";
        else if (
          Object.values(lock.packages).some(
            (p) =>
              p.link ||
              (p.resolved &&
                !p.resolved.startsWith("https://registry.npmjs.org/")),
          )
        )
          reason =
            "Only public npm registry dependencies are supported. Remove local links, private registries, and custom package downloads.";
        else adapter = "vite";
      } catch {
        reason =
          "package-lock.json is not valid JSON. Regenerate the lockfile for this frontend.";
      }
    }
  } else if (
    pkg?.scripts?.start &&
    /\b(node|next|nuxt|tsx|ts-node)\b/.test(pkg.scripts.start)
  )
    reason =
      "This app needs a backend process. Select a self-contained static or Vite frontend.";
  else if (
    files.some((f) => ["index.html", "public/index.html"].includes(f.path))
  )
    adapter = "static";
  else
    reason =
      "No supported frontend found. Choose a folder containing index.html, public/index.html, or a locked Vite project.";
  const candidates = [];
  if (!adapter) {
    for (const file of files) {
      if (/^[\w@-]+\/(package\.json|index\.html)$/.test(file.path))
        candidates.push(file.path.split("/")[0]);
    }
  }
  return {
    supported: Boolean(adapter),
    adapter,
    reason,
    candidates: [...new Set(candidates)].slice(0, 12),
    fileCount: files.length,
    bytes,
    directory,
    packageName: pkg?.name || null,
    note:
      adapter === "static"
        ? "Frontend files only. API/server-dependent behavior may need manual review."
        : "npm ci and the Vite production build execute only inside Docker.",
  };
}

const publicPackages = new Set();
async function inspectPublicPackages(sourceDir, directory, analysis) {
  if (analysis.adapter !== "vite") return analysis;
  const lock = JSON.parse(
    fs.readFileSync(
      path.join(sourceDir, directory, "package-lock.json"),
      "utf8",
    ),
  );
  const names = [
    ...new Set(
      Object.keys(lock.packages)
        .filter((p) => p.includes("node_modules/"))
        .map((p) => p.split("node_modules/").at(-1)),
    ),
  ].filter((n) => !publicPackages.has(n));
  for (let i = 0; i < names.length; i += 6) {
    const results = await Promise.all(
      names.slice(i, i + 6).map(async (name) => {
        for (let attempt = 0; attempt < 3; attempt++)
          try {
            const response = await fetch(
              `https://registry.npmjs.org/${encodeURIComponent(name)}`,
              {
                method: "HEAD",
                headers: { Connection: "close" },
                signal: AbortSignal.timeout(5000),
              },
            );
            if (!response.ok)
              return `Package ${name} is not publicly accessible on npm. Private or unavailable packages cannot be scanned.`;
            publicPackages.add(name);
            return null;
          } catch {
            if (attempt === 2)
              return `Public npm availability could not be checked for ${name}. Connect to the internet and recheck this project before installation.`;
          }
      }),
    );
    const reason = results.find(Boolean);
    if (reason) return { ...analysis, supported: false, reason };
  }
  return analysis;
}

export async function registerProject({
  sourceDir,
  kind,
  name,
  repoUrl = null,
  directory = "",
  projectKey,
}) {
  const analysis = await inspectPublicPackages(
    sourceDir,
    directory,
    inspectProject(sourceDir, directory),
  );
  const id = newId("project");
  const key =
    projectKey ||
    crypto
      .createHash("sha256")
      .update(`${kind}|${repoUrl || name}|${directory}`)
      .digest("hex")
      .slice(0, 20);
  const doc = {
    id,
    key,
    kind,
    name,
    repoUrl,
    sourceDir,
    directory,
    ...analysis,
    createdAt: new Date().toISOString(),
  };
  await store.insert("projects", doc);
  return publicProject(doc);
}
export function publicProject(project) {
  const { sourceDir, ...safe } = project;
  return safe;
}

export async function preflightProject(input) {
  if (input.projectId) {
    const existing = await store.get("projects", input.projectId);
    if (!existing || !fs.existsSync(existing.sourceDir))
      throw bad(
        "This imported project is no longer available. Import it again.",
        404,
      );
    const directory = input.directory ?? existing.directory;
    const analysis = await inspectPublicPackages(
      existing.sourceDir,
      directory,
      inspectProject(existing.sourceDir, directory),
    );
    const key =
      directory === existing.directory || existing.kind === "fixed"
        ? existing.key
        : crypto
            .createHash("sha256")
            .update(
              `${existing.kind}|${existing.repoUrl || existing.name}|${directory}`,
            )
            .digest("hex")
            .slice(0, 20);
    const updated = await store.update("projects", existing.id, {
      ...analysis,
      directory,
      key,
    });
    return publicProject(updated);
  }
  const source = input.source || { kind: "sample" };
  const id = newId("source");
  const sourceDir = path.join(config.dataDir, "projects", id);
  fs.mkdirSync(path.dirname(sourceDir), { recursive: true });
  if (source.kind === "sample") {
    fs.cpSync(path.join(root, "tests/fixtures/storefront"), sourceDir, {
      recursive: true,
      filter: (p) => !excluded(path.basename(p)),
    });
    return registerProject({
      sourceDir,
      kind: "sample",
      name: "Acme storefront",
      projectKey: "bundled-storefront",
      directory: input.directory || "",
    });
  }
  if (source.kind !== "github")
    throw bad(
      "Choose the sample, import a local folder, or enter a public GitHub repository.",
    );
  const slug = String(source.repoUrl || "")
    .trim()
    .replace(/^https:\/\/github\.com\//i, "")
    .replace(/\.git\/?$/, "")
    .replace(/\/$/, "");
  if (
    !/^[\w.-]+\/[\w.-]+$/.test(slug) ||
    slug.split("/").some((p) => p === "." || p === "..")
  )
    throw bad("Use a public GitHub URL or owner/repository.");
  const response = await fetch(`https://api.github.com/repos/${slug}`, {
    headers: { "User-Agent": "Causix-local" },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok)
    throw bad(
      "The public repository could not be accessed. Check its URL and GitHub availability or rate limits. Private repositories are not part of local preflight.",
    );
  const metadata = await response.json();
  if (metadata.private) throw bad("Choose a public repository.");
  if (metadata.size > 100 * 1024)
    throw bad(
      "This repository is too large for a focused local scan. Import just its small frontend folder instead.",
    );
  try {
    await git(
      path.dirname(sourceDir),
      "clone",
      "--depth",
      "1",
      "--filter=blob:limit=5m",
      `https://github.com/${slug}.git`,
      sourceDir,
    );
    if (!input.directory) sourceFiles(sourceDir);
    const project = await registerProject({
      sourceDir,
      kind: "github",
      name: slug,
      repoUrl: `https://github.com/${slug}`,
      directory: input.directory || "",
    });
    const sourceSha = await git(sourceDir, "rev-parse", "HEAD");
    const saved = await store.update("projects", project.id, {
      defaultBranch: metadata.default_branch,
      sourceSha,
    });
    return publicProject(saved);
  } catch (err) {
    fs.rmSync(sourceDir, { recursive: true, force: true });
    throw bad(`Repository import failed: ${err.message.slice(0, 250)}`);
  }
}

export async function importFolder(req) {
  const sourceDir = path.join(config.dataDir, "projects", newId("import"));
  fs.mkdirSync(sourceDir, { recursive: true });
  let name = "Local frontend",
    bytes = 0,
    count = 0,
    failure;
  const tasks = [],
    outputs = new Set();
  try {
    const parser = Busboy({
      headers: req.headers,
      preservePath: true,
      limits: {
        files: PROJECT_LIMITS.files,
        fileSize: PROJECT_LIMITS.fileBytes,
        fields: 2,
        fieldSize: 500,
        parts: PROJECT_LIMITS.files + 2,
      },
    });
    parser.on("field", (field, value) => {
      if (field === "name")
        name = value.replace(/[<>\x00-\x1f]/g, "").slice(0, 100) || name;
    });
    parser.on("file", (_field, file, info) => {
      const relative = String(info.filename || "").replaceAll("\\", "/");
      if (
        !relative ||
        relative.startsWith("/") ||
        relative.split("/").some((p) => !p || p === ".." || p === ".") ||
        /[\x00-\x1f:]/.test(relative)
      ) {
        failure ||= bad("A file contains an invalid relative path.");
        file.resume();
        return;
      }
      if (relative.split("/").some(excluded)) {
        file.resume();
        return;
      }
      const dest = path.resolve(sourceDir, relative);
      if (!dest.startsWith(path.resolve(sourceDir) + path.sep)) {
        failure ||= bad("A file leaves the imported project.");
        file.resume();
        return;
      }
      count++;
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const output = fs.createWriteStream(dest, { flags: "wx" });
      outputs.add(output);
      output.once("close", () => outputs.delete(output));
      file.once("error", (err) => output.destroy(err));
      file.on("limit", () => {
        failure ||= bad(
          "An imported file exceeds 5 MiB. Choose a smaller frontend folder.",
        );
      });
      file.on("data", (chunk) => {
        bytes += chunk.length;
        if (bytes > PROJECT_LIMITS.bytes) {
          failure ||= bad("The imported project exceeds 50 MiB.");
          output.destroy();
          file.unpipe(output);
          file.resume();
        }
      });
      file.pipe(output);
      tasks.push(
        finished(output).catch((err) => {
          failure ||= bad(`Could not import the folder: ${err.message}`);
          file.resume();
        }),
      );
    });
    for (const event of ["filesLimit", "fieldsLimit", "partsLimit"])
      parser.on(event, () => {
        failure ||= bad("The import exceeds its file or field limit.");
      });
    const abort = () =>
      parser.destroy(
        bad("The folder upload was interrupted. Choose the folder again."),
      );
    req.once("aborted", abort);
    parser.once("error", (err) => {
      for (const output of outputs) output.destroy(err);
    });
    req.pipe(parser);
    try {
      await finished(parser);
    } finally {
      req.off("aborted", abort);
    }
    await Promise.all(tasks);
    if (failure) throw failure;
    if (!count)
      throw bad("No source files were imported. Choose a project folder.");
    return await registerProject({ sourceDir, kind: "import", name });
  } catch (err) {
    await Promise.allSettled(tasks);
    fs.rmSync(sourceDir, { recursive: true, force: true });
    throw err.status ? err : bad(err.message);
  }
}
