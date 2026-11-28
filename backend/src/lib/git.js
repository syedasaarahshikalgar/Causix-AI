import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { execution } from "./execution.js";

/** Run git. Commits use a fixed bot identity so they work on machines with no git config. */
export function git(cwd, ...args) {
  return new Promise((resolve, reject) => {
    execFile("git", ["-c", "user.name=Causix AI", "-c", "user.email=bot@causix.ai", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args], { cwd, maxBuffer: 16 * 1024 * 1024, timeout: 120000, signal: execution.getStore()?.signal, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null" } }, (err, stdout, stderr) => {
      if (err) reject(Object.assign(new Error(`git ${args[0]} failed: ${(stderr || err.message).trim().split("\n").pop()}`), { stderr }));
      else resolve(stdout.trim());
    });
  });
}

export const headSha = (cwd) => git(cwd, "rev-parse", "HEAD");
export const currentBranch = (cwd) => git(cwd, "rev-parse", "--abbrev-ref", "HEAD");

/** Copy the working tree (without .git or node_modules) to dest. Platform independent, so no tar needed. */
export function snapshot(srcDir, dest) {
  fs.rmSync(dest, { recursive: true, force: true });
  fs.cpSync(srcDir, dest, { recursive: true, filter: (p) => !["node_modules", ".git"].includes(path.basename(p)) });
}
