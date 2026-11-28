import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { DEFAULT_GEMINI_MODEL } from "../../shared/gemini.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(root, "../.env"), quiet: true });
dotenv.config({ path: path.join(root, ".env") });
const env = process.env;
const list = (v, fallback) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : fallback);
const firebaseProjectId = env.FIREBASE_PROJECT_ID || "";

export const config = {
  port: Number(env.PORT || 4000),
  clientOrigin: env.CLIENT_ORIGIN || "http://localhost:5173",
  publicApiUrl: (env.PUBLIC_API_URL || `http://localhost:${env.PORT || 4000}`).replace(/\/$/, ""),
  dataDir: path.resolve(env.DATA_DIR || path.join(root, "data")),
  workDir: path.resolve(env.WORK_DIR || path.join(root, "workspace")),

  mongoUri: env.MONGODB_URI || "",
  mongoDb: env.MONGODB_DB || "causix",
  firebaseProjectId,
  authProvider: env.AUTH_PROVIDER || (firebaseProjectId ? "firebase" : "local"),

  // LLM access always goes through llm/index.js, so switching provider is a config change.
  llmProviders: list(env.LLM_PROVIDERS, ["gemini", "groq", "ollama"]),
  geminiKey: env.GEMINI_API_KEY || "",
  geminiModel: env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
  aiMaxRequestsPerScan: Math.min(10, Math.max(1, Number.parseInt(env.AI_MAX_REQUESTS_PER_SCAN, 10) || 4)),
  aiMaxRequestsPerMinute: Math.min(20, Math.max(1, Number.parseInt(env.AI_MAX_REQUESTS_PER_MINUTE, 10) || 5)),
  groqKey: env.GROQ_API_KEY || "",
  groqModel: env.GROQ_MODEL || "llama-3.3-70b-versatile",
  ollamaUrl: env.OLLAMA_URL || "",
  ollamaModel: env.OLLAMA_MODEL || "llama3.1",

  githubToken: env.GITHUB_TOKEN || "",
  githubClientId: env.GITHUB_CLIENT_ID || "",
  githubClientSecret: env.GITHUB_CLIENT_SECRET || "",
  githubWebhookSecret: env.GITHUB_WEBHOOK_SECRET || "",

  chromiumPath: env.CHROMIUM_PATH || undefined,
  verifyMode: env.VERIFY_MODE || "auto", // auto | docker | static
  maxPatchesPerScan: Number(env.MAX_PATCHES_PER_SCAN || 8),
  maxConcurrentScans: Number(env.MAX_CONCURRENT_SCANS || 1),
  // file:// repos let API callers read local paths, so they stay off unless explicitly enabled (tests/demo only).
  allowLocalRepos: env.ALLOW_LOCAL_REPOS === "true",

  // Agent guardrails: editable at runtime from the Settings screen.
  guardrails: {
    respectRobots: true,
    blockDestructive: true,
    maxRequestsPerMinute: Number(env.RATE_LIMIT_RPM || 60),
    maxRetries: 3,
  },
};
