import fs from "node:fs";
import { spawnSync } from "node:child_process";
for (const name of ["package.json", "package-lock.json"])
  if (fs.existsSync("/src/" + name))
    fs.copyFileSync("/src/" + name, "/app/" + name);
const result = spawnSync(
  "npm",
  ["audit", "--json", "--package-lock-only", "--ignore-scripts"],
  {
    cwd: "/app",
    timeout: 45000,
    maxBuffer: 4 * 1024 * 1024,
    env: {
      PATH: process.env.PATH,
      HOME: "/tmp",
      npm_config_cache: "/tmp/npm-cache",
    },
  },
);
let report;
try {
  report = JSON.parse(result.stdout?.toString() || "");
} catch {
  report = {
    error: {
      summary: result.error?.message || "npm audit returned no valid report.",
    },
  };
}
console.log(JSON.stringify(report));
