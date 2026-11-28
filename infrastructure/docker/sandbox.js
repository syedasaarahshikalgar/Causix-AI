import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

const runnerDir = path.dirname(fileURLToPath(import.meta.url));
const IMAGE = "node:22-alpine";
const activeContainers = new Set();
const LIMITS = [
  "--init",
  "--cap-drop",
  "ALL",
  "--security-opt",
  "no-new-privileges",
  "--memory",
  "1g",
  "--cpus",
  "1",
  "--pids-limit",
  "256",
  "--read-only",
  "--user",
  "1000:1000",
  "--tmpfs",
  "/app:rw,exec,size=1073741824,uid=1000,gid=1000",
  "--tmpfs",
  "/tmp:rw,noexec,size=268435456,uid=1000,gid=1000",
];
export function docker(args, { signal, timeout = 180000, onOutput } = {}) {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = execFile(
      "docker",
      args,
      { timeout, signal, maxBuffer: 16 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err)
          reject(
            Object.assign(
              new Error((stderr || err.message).trim().slice(-1400)),
              { cause: err },
            ),
          );
        else resolve(stdout.trim());
      },
    );
    if (onOutput) {
      child.stdout.on("data", onOutput);
      child.stderr.on("data", onOutput);
    }
  });
}
let imageReady;
async function ensureImage(signal, log = () => {}) {
  if (!imageReady)
    imageReady = (async () => {
      try {
        await docker(["image", "inspect", IMAGE], { signal, timeout: 5000 });
      } catch {
        signal?.throwIfAborted();
        log(
          "Preparing the trusted Node 22 sandbox image. The first download can take a few minutes.",
        );
        await docker(["pull", IMAGE], { signal, timeout: 240000 });
      }
    })().catch((err) => {
      imageReady = null;
      throw err;
    });
  await imageReady;
}
const nameFor = (name) =>
  `causix-local-${String(name)
    .replace(/[^a-z\d-]/gi, "")
    .slice(-24)}-${crypto.randomBytes(3).toString("hex")}`;
const stopContainer = (name) =>
  docker(["rm", "-f", name], { timeout: 10000 })
    .catch(() => {})
    .finally(() => activeContainers.delete(name));
export const stopAllSandboxes = () =>
  Promise.allSettled([...activeContainers].map(stopContainer));
export async function cleanupScanSandboxes(scanId) {
  const ids = await docker(
    ["ps", "-aq", "--filter", `label=causix.scan=${scanId}`],
    { timeout: 5000 },
  ).catch(() => "");
  await Promise.allSettled(
    ids
      .split(/\s+/)
      .filter((id) => /^[a-f0-9]{12,64}$/.test(id))
      .map(stopContainer),
  );
}

export async function startSandbox({
  dir,
  adapter,
  name = "preview",
  signal,
  log = () => {},
}) {
  await ensureImage(signal, log);
  const id = nameFor(name);
  activeContainers.add(id);
  const stop = () => stopContainer(id);
  const abort = () => {
    void stop();
  };
  signal?.addEventListener("abort", abort, { once: true });
  try {
    await docker(
      [
        "run",
        "-d",
        "--name",
        id,
        "--label",
        "causix.local=true",
        "--label",
        `causix.scan=${name.replace(/-verify$/, "")}`,
        ...LIMITS,
        "-v",
        `${fs.realpathSync(dir)}:/src:ro`,
        "-v",
        `${runnerDir}:/runner:ro`,
        "-p",
        "127.0.0.1::3000",
        IMAGE,
        "node",
        "/runner/runner.mjs",
        adapter,
      ],
      { signal },
    );
    const mapped = (await docker(["port", id, "3000"], { signal }))
      .split("\n")[0]
      .split(":")
      .pop();
    const url = `http://127.0.0.1:${mapped}`;
    const deadline = Date.now() + (adapter === "vite" ? 330000 : 30000);
    let ready = false;
    log(
      adapter === "vite"
        ? "Installing locked dependencies and building Vite inside Docker."
        : "Starting the read-only static preview inside Docker.",
    );
    while (Date.now() < deadline) {
      signal?.throwIfAborted();
      const running = await docker(
        ["inspect", "--format", "{{.State.Running}}", id],
        { signal, timeout: 5000 },
      );
      if (running !== "true") {
        const logs = await docker(["logs", "--tail", "18", id], {
          timeout: 5000,
        }).catch(() => "");
        throw new Error(
          `Sandbox startup failed. ${logs.slice(-1200) || "Check the project build and package-lock.json."}`,
        );
      }
      try {
        const response = await fetch(url, {
          signal: AbortSignal.any([
            signal || new AbortController().signal,
            AbortSignal.timeout(1000),
          ]),
        });
        if (response.ok) {
          ready = true;
          break;
        }
      } catch {
        signal?.throwIfAborted();
      }
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
    if (!ready)
      throw new Error(
        "The supported frontend did not start inside the sandbox in time.",
      );
    if (adapter === "vite") {
      const artifacts = JSON.parse(
        await docker(["exec", id, "node", "/runner/maps.mjs"], { signal }),
      );
      for (const artifact of artifacts) {
        if (
          !/^dist\/[\w./@-]+\.(js|map)$/.test(artifact.file) ||
          artifact.file.split("/").includes("..")
        )
          continue;
        const dest = path.resolve(dir, artifact.file);
        if (!dest.startsWith(path.resolve(dir) + path.sep)) continue;
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, Buffer.from(artifact.content, "base64"));
      }
    }
    return {
      url,
      mode: "docker",
      adapter,
      id,
      async stop() {
        signal?.removeEventListener("abort", abort);
        await stop();
      },
    };
  } catch (err) {
    signal?.removeEventListener("abort", abort);
    await stop();
    throw err;
  }
}

export async function sandboxAudit(
  dir,
  { signal, log = () => {}, scanId = "audit" } = {},
) {
  if (!fs.existsSync(path.join(dir, "package-lock.json")))
    return {
      vulnerabilities: [],
      message: "npm audit skipped: package-lock.json is missing.",
      level: "info",
    };
  await ensureImage(signal, log);
  const id = nameFor("audit");
  activeContainers.add(id);
  const abort = () => {
    void stopContainer(id);
  };
  signal?.addEventListener("abort", abort, { once: true });
  try {
    const raw = await docker(
      [
        "run",
        "--rm",
        "--name",
        id,
        "--label",
        "causix.local=true",
        "--label",
        `causix.scan=${scanId}`,
        ...LIMITS,
        "-v",
        `${fs.realpathSync(dir)}:/src:ro`,
        "-v",
        `${runnerDir}:/runner:ro`,
        IMAGE,
        "node",
        "/runner/audit.mjs",
      ],
      { signal, timeout: 60000 },
    );
    const report = JSON.parse(raw);
    if (report.error || !report.vulnerabilities)
      return {
        vulnerabilities: [],
        message: `npm audit unavailable: ${report.error?.summary || "No vulnerability data returned."}`,
        level: "error",
      };
    return {
      vulnerabilities: Object.values(report.vulnerabilities)
        .filter((v) => ["critical", "high"].includes(v.severity))
        .slice(0, 5),
      message: null,
      level: null,
    };
  } catch (err) {
    signal?.throwIfAborted();
    return {
      vulnerabilities: [],
      message: `npm audit unavailable: ${err.message.slice(0, 180)}`,
      level: "error",
    };
  } finally {
    signal?.removeEventListener("abort", abort);
    await stopContainer(id);
  }
}
