import "dotenv/config";
import express from "express";
import http from "node:http";
import path from "node:path";
import { createServer } from "../frontend/node_modules/vite/dist/node/index.js";
import { attachLocalRuntime } from "../backend/src/local/runtime.js";

const app = express();
const port = Number(process.env.CAUSIX_DEV_PORT || 5173);
const server = http.createServer(app);
let vite;
let runtime;

try {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("CAUSIX_DEV_PORT must be an integer between 1 and 65535.");
  }
  // Claim the app port before starting Vite so a duplicate launch cannot
  // leave an HMR server behind. HMR shares this server instead of port 24678.
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  if (process.env.CAUSIX_MODE === "hosted") {
    process.env.VITE_CAUSIX_HOSTED = "1";
    const { createHostedApp } = await import("../hosted/service.js");
    const { HostedDatabase } = await import("../hosted/database.js");
    const { localSqlClient } = await import("../hosted/local-database.js");
    const fs = await import("node:fs");
    const dataDir = process.env.DATA_DIR || "backend/data";
    fs.mkdirSync(dataDir, { recursive: true });
    const client = localSqlClient(path.join(dataDir, "hosted-preview.sqlite"));
    const database = new HostedDatabase(client);
    await database.ready;
    // A deliberate local restart always starts at login, preserving accounts/results.
    await database.revokeAllSessions();
    app.use(createHostedApp(database));
    runtime = { close: async () => client.close() };
    console.log("Hosted source-analysis preview · local SQLite storage · no Docker required");
  } else runtime = await attachLocalRuntime(app, server, { resetSessions: true });
  vite = await createServer({
    configFile: "frontend/vite.config.js",
    root: "frontend",
    server: {
      middlewareMode: true,
      hmr: { server },
      fs: { strict: true, allow: [path.resolve("frontend")] },
    },
    appType: "spa",
  });
  app.use(vite.middlewares);
  console.log(`Causix: http://127.0.0.1:${port}`);
} catch (err) {
  if (err.code === "EADDRINUSE") {
    console.error(
      `Port ${port} is already in use. Open http://127.0.0.1:${port} if Causix is already running, or stop that server first.`,
    );
    console.error("To use another port: CAUSIX_DEV_PORT=5174 npm run dev");
  } else console.error(`Could not start Causix: ${err.message}`);
  await vite?.close();
  await runtime?.close();
  await new Promise((resolve) => server.close(resolve));
  process.exitCode = 1;
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, async () => {
    await vite?.close();
    await runtime?.close();
    server.close(() => process.exit(0));
  });
}
