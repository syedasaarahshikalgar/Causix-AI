import { spawn } from "node:child_process";
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(
    "Causix requires Node.js 22.13 or newer. Install Node.js, then run npm run setup again.",
  );
  process.exit(1);
}
function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.platform === "win32" ? "npm.cmd" : "npm",
      args,
      { stdio: "inherit", shell: process.platform === "win32" },
    );
    child.once("error", reject);
    child.once("exit", (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`npm ${args.join(" ")} exited with code ${code}`)),
    );
  });
}
try {
  await run(["ci"]);
  await run(["ci", "--prefix", "frontend", "--include=dev"]);
  await run(["exec", "--", "playwright", "install", "chromium"]);
  const { readiness } = await import("../backend/src/local/readiness.js");
  const result = await readiness();
  console.log("\nCausix setup complete.");
  for (const check of result.checks)
    console.log(
      `${check.ok ? "READY" : "ACTION NEEDED"}  ${check.name}: ${check.detail}`,
    );
  console.log(
    "\nStart Docker Desktop, then run: npm run dev\nOpen: http://127.0.0.1:5173\nNo API key or cloud account is required for the sample.",
  );
} catch (err) {
  console.error(`Setup stopped: ${err.message}`);
  process.exitCode = 1;
}
