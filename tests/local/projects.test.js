import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  inspectProject,
  sourceFiles,
  excluded,
} from "../../backend/src/local/projects.js";
import { LocalScanRequestSchema, PatchSchema } from "../../shared/schemas.js";

const temp = (fn) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "causix-preflight-"));
  try {
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};
test("preflight accepts a static site without running repository code", () =>
  temp((dir) => {
    fs.writeFileSync(path.join(dir, "index.html"), "<h1>Small site</h1>");
    assert.equal(inspectProject(dir).adapter, "static");
    assert.equal(inspectProject(dir).fileCount, 1);
  }));
test("Vite needs an independent package and a lockfile; backend/framework apps are rejected", () =>
  temp((dir) => {
    const write = (pkg) =>
      fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(pkg));
    write({
      devDependencies: { vite: "^8.0.0" },
      scripts: { build: "vite build" },
    });
    assert.match(inspectProject(dir).reason, /package-lock/);
    fs.writeFileSync(
      path.join(dir, "package-lock.json"),
      JSON.stringify({ lockfileVersion: 3, packages: { "": {} } }),
    );
    assert.equal(inspectProject(dir).adapter, "vite");
    write({ workspaces: ["frontend"] });
    assert.equal(inspectProject(dir).supported, false);
    write({ dependencies: { next: "^16" } });
    assert.match(inspectProject(dir).reason, /next/);
    write({ dependencies: { express: "^4" } });
    assert.match(inspectProject(dir).reason, /express/);
    write({ dependencies: { local: "workspace:*" } });
    assert.equal(inspectProject(dir).supported, false);
  }));
test("source snapshots exclude secrets, dependencies, generated files and symlinks", () =>
  temp((dir) => {
    fs.writeFileSync(path.join(dir, "index.html"), "<h1>Safe</h1>");
    for (const name of [".env", ".env.local", ".npmrc", "private.key"])
      fs.writeFileSync(path.join(dir, name), "secret");
    fs.mkdirSync(path.join(dir, "node_modules"));
    fs.writeFileSync(path.join(dir, "node_modules", "bad.js"), "bad");
    fs.symlinkSync("/etc/passwd", path.join(dir, "outside.js"));
    assert.deepEqual(
      sourceFiles(dir).files.map((f) => f.path),
      ["index.html"],
    );
    assert.equal(excluded(".env.production"), true);
    assert.equal(excluded("accounts.sqlite"), true);
    assert.equal(excluded("accounts.sqlite-wal"), true);
    assert.throws(() => inspectProject(dir, "../"), /relative/);
  }));
test("directory candidates let a user choose a smaller frontend", () =>
  temp((dir) => {
    fs.mkdirSync(path.join(dir, "frontend"));
    fs.writeFileSync(
      path.join(dir, "frontend/index.html"),
      "<h1>Frontend</h1>",
    );
    assert.deepEqual(inspectProject(dir).candidates, ["frontend"]);
    assert.equal(inspectProject(dir, "frontend").supported, true);
  }));
test("local contracts enforce budgets and validate patch handoffs", () => {
  assert.equal(LocalScanRequestSchema.parse({ projectId: "p" }).maxPages, 5);
  for (const settings of [
    { maxPages: 11 },
    { maxPatches: 6 },
    { maxAttempts: 4 },
  ])
    assert.equal(
      LocalScanRequestSchema.safeParse({ projectId: "p", ...settings }).success,
      false,
    );
  assert.equal(
    LocalScanRequestSchema.safeParse({ repoUrl: "https://github.com/a/b" })
      .success,
    false,
  );
  assert.equal(
    PatchSchema.safeParse({ file: "a.js", diff: 123 }).success,
    false,
  );
});

test("preflight rejects oversized snapshots and invalid or private-registry lockfiles", () =>
  temp((dir) => {
    fs.writeFileSync(path.join(dir, "index.html"), "site");
    fs.writeFileSync(
      path.join(dir, "package.json"),
      JSON.stringify({
        devDependencies: { vite: "^8" },
        scripts: { build: "vite build" },
      }),
    );
    fs.writeFileSync(path.join(dir, "package-lock.json"), "not-json");
    assert.match(inspectProject(dir).reason, /not valid JSON/);
    fs.writeFileSync(
      path.join(dir, "package-lock.json"),
      JSON.stringify({
        lockfileVersion: 3,
        packages: {
          "": {},
          "node_modules/private": {
            resolved: "https://private.example/package.tgz",
          },
        },
      }),
    );
    assert.match(inspectProject(dir).reason, /public npm/);
    const oversized = path.join(dir, "large.bin");
    fs.writeFileSync(oversized, "");
    fs.truncateSync(oversized, 51 * 1024 * 1024);
    assert.throws(() => sourceFiles(dir), /too large/);
    fs.unlinkSync(oversized);
    for (let i = 0; i < 2000; i++)
      fs.writeFileSync(path.join(dir, `file-${i}.txt`), "x");
    assert.throws(() => sourceFiles(dir), /too large/);
  }));
