import fs from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { chromium } from "playwright";
import { config } from "../config.js";

const exec = promisify(execFile);
export async function readiness() {
  const [git, dockerCli, daemon] = await Promise.all([
    exec("git", ["--version"], { timeout: 4000 }).then(
      (r) => ({ ok: true, detail: r.stdout.trim() }),
      () => ({ ok: false, detail: "Install Git, then restart this app." }),
    ),
    exec("docker", ["--version"], { timeout: 4000 }).then(
      (r) => ({ ok: true, detail: r.stdout.trim() }),
      () => ({
        ok: false,
        detail: "Install Docker Desktop. Repository execution requires Docker.",
      }),
    ),
    exec("docker", ["info", "--format", "{{.ServerVersion}}"], {
      timeout: 5000,
    }).then(
      (r) => ({
        ok: true,
        detail: `Docker engine ${r.stdout.trim()} is running.`,
      }),
      () => ({
        ok: false,
        detail:
          "Start Docker Desktop, wait for its engine to be ready, then click Recheck.",
      }),
    ),
  ]);
  const version = process.versions.node.split(".").map(Number);
  const node = {
    ok: version[0] > 22 || (version[0] === 22 && version[1] >= 13),
    detail: `Node.js ${process.versions.node}; requires 22.13 or newer.`,
  };
  const browser = {
    ok: fs.existsSync(config.chromiumPath || chromium.executablePath()),
    detail: fs.existsSync(config.chromiumPath || chromium.executablePath())
      ? "Playwright Chromium is installed."
      : "Run npm run setup (or npx playwright install chromium), then Recheck.",
  };
  const checks = [
    { id: "node", name: "Node.js", ...node },
    { id: "git", name: "Git", ...git },
    { id: "chromium", name: "Chromium", ...browser },
    { id: "docker", name: "Docker installed", ...dockerCli },
    { id: "daemon", name: "Docker engine", ...daemon },
  ];
  return {
    mode: "local",
    ready: checks.every((c) => c.ok),
    checks,
    limits: {
      maxPages: 10,
      maxPatches: 5,
      maxAttempts: config.guardrails.maxRetries,
      maxFiles: 2000,
      maxMiB: 50,
      maxMinutes: 10,
    },
    ai: {
      configured: Boolean(
        config.geminiKey || config.groqKey || config.ollamaUrl,
      ),
      providers: config.llmProviders,
    },
    checkedAt: new Date().toISOString(),
  };
}
