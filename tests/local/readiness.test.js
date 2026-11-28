import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

test("readiness identifies missing tools and a stopped Docker engine before scanning", () => {
  if (process.platform === "win32") return;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "causix-readiness-"));
  const run = () =>
    JSON.parse(
      execFileSync(
        process.execPath,
        [
          "--input-type=module",
          "-e",
          "const {readiness}=await import('./backend/src/local/readiness.js'); console.log(JSON.stringify(await readiness()));",
        ],
        {
          cwd: process.cwd(),
          env: {
            ...process.env,
            PATH: dir,
            CHROMIUM_PATH: path.join(dir, "missing-chromium"),
          },
          encoding: "utf8",
        },
      ).trim(),
    );
  try {
    let result = run();
    assert.equal(result.ready, false);
    assert.match(
      result.checks.find((c) => c.id === "git").detail,
      /Install Git/,
    );
    assert.equal(result.checks.find((c) => c.id === "chromium").ok, false);
    fs.writeFileSync(
      path.join(dir, "git"),
      '#!/bin/sh\necho "git version test"\n',
      { mode: 0o755 },
    );
    fs.writeFileSync(
      path.join(dir, "docker"),
      '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "Docker version test"; else exit 1; fi\n',
      { mode: 0o755 },
    );
    result = run();
    assert.equal(result.checks.find((c) => c.id === "git").ok, true);
    assert.equal(result.checks.find((c) => c.id === "docker").ok, true);
    assert.equal(result.checks.find((c) => c.id === "daemon").ok, false);
    assert.match(
      result.checks.find((c) => c.id === "daemon").detail,
      /Start Docker Desktop.*Recheck/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
