// Causix AI backend: Express REST API + Socket.io live feed.
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import express from "express";
import cors from "cors";
import { Server } from "socket.io";
import { ZodError } from "zod";
import { config } from "./config.js";
import { initStore } from "./store.js";
import { bus } from "./events.js";
import { authEnabled, authMode, verifyToken } from "./auth.js";
import { dockerAvailable } from "./sandbox/preview.js";
import { createApi, loadSettings, webhookHandler } from "./api.js";

await initStore();
await loadSettings();

const origins = config.clientOrigin.split(",").map((s) => s.trim());
const app = express();
app.disable("x-powered-by");
app.use(cors({ origin: origins }));

// The webhook needs the raw body to verify GitHub's HMAC signature, so it is mounted before express.json().
app.post("/api/github/webhook", express.raw({ type: "*/*", limit: "5mb" }), webhookHandler);
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", async (req, res) =>
  res.json({ ok: true, store: config.mongoUri ? "mongodb" : "file", auth: authEnabled, authProvider: authMode, llm: config.llmProviders, docker: await dockerAvailable(), time: new Date().toISOString() }),
);

// Screenshots are loaded by <img> tags, which cannot send a bearer token. File names are unguessable ids.
fs.mkdirSync(path.join(config.dataDir, "screenshots"), { recursive: true });
app.use("/screenshots", express.static(path.join(config.dataDir, "screenshots"), { maxAge: "1h" }));

app.use("/api", createApi());

app.use("/api", (req, res) => res.status(404).json({ error: "Not found" }));
app.use((err, req, res, next) => {
  if (err instanceof ZodError) return res.status(400).json({ error: err.issues.map((i) => `${i.path.join(".") || "request"}: ${i.message}`).join("; ") });
  const status = err.status ?? 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? "Internal server error" : err.message });
});

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: origins } });

io.use(async (socket, next) => {
  try {
    await verifyToken(socket.handshake.auth?.token);
    next();
  } catch {
    next(new Error("unauthorized"));
  }
});
bus.on("agent", (event) => io.emit("agent", event));
bus.on("pipeline", (payload) => io.emit("pipeline", payload));

server.once("error", async (err) => {
  if (err.code !== "EADDRINUSE") throw err;

  try {
    const response = await fetch(`http://127.0.0.1:${config.port}/api/health`);
    const health = await response.json();
    if (response.ok && health.ok) {
      console.log(`Causix AI backend is already running on http://localhost:${config.port}`);
      process.exit(0);
    }
  } catch {
    // The port belongs to another process or no longer responds.
  }

  console.error(`Port ${config.port} is already in use by another process. Stop that process or set PORT to a free port.`);
  process.exit(1);
});

server.listen(config.port, () => {
  console.log(`Causix AI backend on http://localhost:${config.port}`);
  console.log(`  auth: ${authMode === "firebase" ? "Firebase" : authMode === "local" ? "local accounts (development)" : "OPEN demo mode"}`);
  console.log(`  llm:  ${config.llmProviders.join(" -> ")} -> mock fallback`);
  dockerAvailable().then((ok) => console.log(`  docker: ${ok ? "available" : "not found: verification uses the static preview"}`));
});

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    io.close();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  });
}
