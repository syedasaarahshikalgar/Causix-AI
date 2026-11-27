import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { config } from "./config.js";
import { newId, store } from "./store.js";

const DEMO_USER = { uid: "demo", email: "demo@causix.ai", name: "Demo user" };
const scrypt = promisify(crypto.scrypt);
const encoder = new TextEncoder();
const LOCAL_ISSUER = "causix-local";
const LOCAL_AUDIENCE = "causix";

export const authMode = config.authProvider;
export const authEnabled = authMode !== "demo";
let firebaseJwks;

function localSigningKey() {
  const file = path.join(config.dataDir, ".local-auth-key");
  fs.mkdirSync(path.dirname(file), { recursive: true });

  try {
    const key = fs.readFileSync(file);
    if (key.length !== 32) throw new Error("Local auth signing key has an invalid length.");
    return key;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  const key = crypto.randomBytes(32);
  try {
    fs.writeFileSync(file, key, { flag: "wx", mode: 0o600 });
    return key;
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    const existing = fs.readFileSync(file);
    if (existing.length !== 32) throw new Error("Local auth signing key has an invalid length.");
    return existing;
  }
}

function publicUser(user) {
  return { uid: user.id, email: user.email, name: user.name };
}

async function passwordDigest(password, salt) {
  return scrypt(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
}

let signupQueue = Promise.resolve();
async function serializeSignup(operation) {
  let release;
  const previous = signupQueue;
  signupQueue = new Promise((resolve) => { release = resolve; });
  await previous;
  try {
    return await operation();
  } finally {
    release();
  }
}

export async function createLocalUser(email, password) {
  if (authMode !== "local") throw Object.assign(new Error("Local account creation is disabled."), { status: 404 });
  return serializeSignup(async () => {
    if ((await store.find("users", { email })).length) {
      throw Object.assign(new Error("An account with this email already exists."), { status: 409 });
    }

    const salt = crypto.randomBytes(16);
    const passwordHash = await passwordDigest(password, salt);
    const user = {
      id: newId("usr"),
      email,
      name: email.split("@")[0],
      passwordSalt: salt.toString("base64"),
      passwordHash: passwordHash.toString("base64"),
      createdAt: new Date().toISOString(),
    };
    await store.insert("users", user);
    return publicUser(user);
  });
}

export async function authenticateLocalUser(email, password) {
  if (authMode !== "local") throw Object.assign(new Error("Local sign-in is disabled."), { status: 404 });
  const user = (await store.find("users", { email }))[0];
  const salt = user ? Buffer.from(user.passwordSalt, "base64") : Buffer.alloc(16);
  const actual = await passwordDigest(password, salt);
  const expected = user ? Buffer.from(user.passwordHash, "base64") : Buffer.alloc(64);
  if (!user || expected.length !== actual.length || !crypto.timingSafeEqual(actual, expected)) {
    throw Object.assign(new Error("Email or password is incorrect."), { status: 401 });
  }
  return publicUser(user);
}

export async function createLocalToken(user) {
  const { SignJWT } = await import("jose");
  return new SignJWT({ email: user.email, name: user.name })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(LOCAL_ISSUER)
    .setAudience(LOCAL_AUDIENCE)
    .setSubject(user.uid)
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(localSigningKey());
}

export async function verifyToken(token) {
  if (authMode === "demo") return DEMO_USER;
  if (!token) throw new Error("Missing token");

  if (authMode === "firebase") {
    if (!config.firebaseProjectId) throw new Error("FIREBASE_PROJECT_ID is required for Firebase authentication.");
    const { createRemoteJWKSet, jwtVerify } = await import("jose");
    firebaseJwks ??= createRemoteJWKSet(new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"));
    const { payload } = await jwtVerify(token, firebaseJwks, { issuer: `https://securetoken.google.com/${config.firebaseProjectId}`, audience: config.firebaseProjectId });
    return { uid: payload.sub, email: payload.email, name: payload.name ?? payload.email };
  }

  if (authMode === "local") {
    const { jwtVerify } = await import("jose");
    const { payload } = await jwtVerify(token, localSigningKey(), { issuer: LOCAL_ISSUER, audience: LOCAL_AUDIENCE });
    const user = await store.get("users", payload.sub);
    if (!user) throw new Error("Account no longer exists.");
    return publicUser(user);
  }

  throw new Error(`Unsupported authentication provider: ${authMode}`);
}

export async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization ?? "";
    req.user = await verifyToken(header.startsWith("Bearer ") ? header.slice(7) : null);
    next();
  } catch {
    res.status(401).json({ error: "Please sign in." });
  }
}
