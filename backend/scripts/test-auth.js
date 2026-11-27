import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "causix-auth-"));
const port = 4056;
const base = `http://localhost:${port}`;
const child = spawn("node", [path.join(here, "../src/server.js")], {
  stdio: ["ignore", "ignore", "inherit"],
  env: {
    ...process.env,
    PORT: String(port),
    DATA_DIR: path.join(tmp, "data"),
    WORK_DIR: path.join(tmp, "work"),
    MONGODB_URI: "",
    AUTH_PROVIDER: "local",
    FIREBASE_PROJECT_ID: "",
    LLM_PROVIDERS: "mock",
  },
});

async function request(url, body, token) {
  const response = await fetch(`${base}${url}`, {
    method: body ? "POST" : "GET",
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, body: await response.json() };
}

let exitCode = 0;
try {
  let health;
  for (let i = 0; i < 40; i++) {
    try {
      health = await request("/api/health");
      if (health.status === 200) break;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.equal(health?.body.authProvider, "local");
  assert.equal(health.body.auth, true);

  const credentials = { email: "Test.User@example.com", password: "correct horse battery" };
  const signup = await request("/api/auth/signup", credentials);
  assert.equal(signup.status, 201);
  assert.equal(signup.body.user.email, "test.user@example.com");
  assert.ok(signup.body.token);
  assert.equal("passwordHash" in signup.body.user, false);

  assert.equal((await request("/api/auth/signup", credentials)).status, 409);
  assert.equal((await request("/api/auth/login", { ...credentials, password: "incorrect password" })).status, 401);

  const login = await request("/api/auth/login", credentials);
  assert.equal(login.status, 200);
  assert.equal((await request("/api/auth/me", null, login.body.token)).body.user.email, "test.user@example.com");
  assert.equal((await request("/api/dashboard")).status, 401);
  assert.equal((await request("/api/dashboard", null, login.body.token)).status, 200);

  await new Promise((resolve) => setTimeout(resolve, 150));
  const persisted = JSON.parse(fs.readFileSync(path.join(tmp, "data", "db.json"), "utf8"));
  const savedUser = persisted.users.find((user) => user.email === "test.user@example.com");
  assert.ok(savedUser.passwordHash);
  assert.notEqual(savedUser.passwordHash, credentials.password);
  assert.ok(fs.existsSync(path.join(tmp, "data", ".local-auth-key")));
  console.log("PASS: local signup, sign-in, session verification, API protection, and password hashing");
} catch (error) {
  console.error("FAIL:", error.message);
  exitCode = 1;
} finally {
  if (child.exitCode === null) {
    await new Promise((resolve) => {
      child.once("exit", resolve);
      child.kill();
    });
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(exitCode);
}
