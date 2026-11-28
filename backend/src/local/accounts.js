import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { DatabaseSync } from "node:sqlite";
import express from "express";

const scrypt = promisify(crypto.scrypt);
const COOKIE = "causix_local_session";
const SESSION_MS = 12 * 60 * 60 * 1000;
const hashToken = (token) =>
  crypto.createHash("sha256").update(token).digest("hex");
const fail = (status, message) => Object.assign(new Error(message), { status });
import { SignupSchema, LoginSchema, emailSchema } from "../../../shared/accounts.js";
export { SignupSchema } from "../../../shared/accounts.js";
const publicUser = (row) => ({ uid: row.id, name: row.name, email: row.email });

export class AccountDatabase {
  constructor(file, { now = () => Date.now() } = {}) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    this.now = now;
    this.db = new DatabaseSync(file);
    fs.chmodSync(file, 0o600);
    this.db
      .exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_salt TEXT NOT NULL, password_hash TEXT NOT NULL, scrypt_n INTEGER NOT NULL,
        scrypt_p INTEGER NOT NULL, created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);`);
  }
  importLegacy(users = []) {
    const insert = this.db.prepare(
      "INSERT OR IGNORE INTO accounts VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    this.db.exec("BEGIN");
    try {
      for (const user of users) {
        if (
          !user.id ||
          !emailSchema.safeParse(user.email).success ||
          Buffer.from(user.passwordHash || "", "base64").length !== 64 ||
          Buffer.from(user.passwordSalt || "", "base64").length !== 16
        )
          continue;
        insert.run(
          user.id,
          user.name || user.email.split("@")[0],
          user.email.trim().toLowerCase(),
          user.passwordSalt,
          user.passwordHash,
          16384,
          1,
          user.createdAt || new Date(this.now()).toISOString(),
        );
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }
  async signup(input) {
    const data = SignupSchema.parse(input);
    if (
      this.db.prepare("SELECT id FROM accounts WHERE email = ?").get(data.email)
    )
      throw fail(
        409,
        "An account with this email already exists. Log in instead.",
      );
    const salt = crypto.randomBytes(16);
    const digest = await scrypt(data.password, salt, 64, {
      N: 32768,
      r: 8,
      p: 3,
      maxmem: 64 * 1024 * 1024,
    });
    const id = `usr_${crypto.randomUUID()}`;
    try {
      this.db
        .prepare("INSERT INTO accounts VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
        .run(
          id,
          data.name,
          data.email,
          salt.toString("base64"),
          digest.toString("base64"),
          32768,
          3,
          new Date(this.now()).toISOString(),
        );
    } catch (err) {
      if (
        this.db
          .prepare("SELECT id FROM accounts WHERE email = ?")
          .get(data.email)
      )
        throw fail(
          409,
          "An account with this email already exists. Log in instead.",
        );
      throw err;
    }
    return { uid: id, name: data.name, email: data.email };
  }
  async login(input) {
    const data = LoginSchema.parse(input);
    const row = this.db
      .prepare("SELECT * FROM accounts WHERE email = ?")
      .get(data.email);
    const actual = await scrypt(
      data.password,
      row ? Buffer.from(row.password_salt, "base64") : Buffer.alloc(16),
      64,
      {
        N: row?.scrypt_n || 32768,
        r: 8,
        p: row?.scrypt_p || 3,
        maxmem: 64 * 1024 * 1024,
      },
    );
    const expected = row
      ? Buffer.from(row.password_hash, "base64")
      : Buffer.alloc(64);
    if (
      !row ||
      expected.length !== actual.length ||
      !crypto.timingSafeEqual(expected, actual)
    )
      throw fail(401, "Email or password is incorrect.");
    return publicUser(row);
  }
  createSession(user) {
    const token = crypto.randomBytes(32).toString("base64url");
    this.db
      .prepare("DELETE FROM sessions WHERE expires_at <= ?")
      .run(this.now());
    this.db
      .prepare("INSERT INTO sessions VALUES (?, ?, ?, ?)")
      .run(hashToken(token), user.uid, this.now() + SESSION_MS, this.now());
    return token;
  }
  session(token) {
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
    const row = this.db
      .prepare(
        "SELECT a.id, a.name, a.email FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.token_hash = ? AND s.expires_at > ?",
      )
      .get(hashToken(token), this.now());
    return row ? publicUser(row) : null;
  }
  revoke(token) {
    if (token)
      this.db
        .prepare("DELETE FROM sessions WHERE token_hash = ?")
        .run(hashToken(token));
  }
  revokeAllSessions() {
    this.db.prepare("DELETE FROM sessions").run();
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.db.close();
  }
}

function cookieToken(req) {
  return String(req.headers.cookie || "")
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1);
}

export function createAccountAuth({ file, legacyUsers = [], resetSessions = false }) {
  const accounts = new AccountDatabase(file);
  accounts.importLegacy(legacyUsers);
  if (resetSessions) accounts.revokeAllSessions();
  const router = express.Router(),
    attempts = new Map();
  const wrap = (handler) => (req, res, next) =>
    Promise.resolve(handler(req, res)).catch(next);
  const session = (req) => accounts.session(cookieToken(req));
  const cookie = (req) => ({
    httpOnly: true,
    sameSite: "lax",
    secure: req.secure,
    path: "/",
    maxAge: SESSION_MS,
  });
  function limit(req, res, next) {
    const now = Date.now(),
      key = `${req.ip}:${req.path}`;
    if (attempts.size > 1000)
      for (const [id, entry] of attempts)
        if (entry.until <= now) attempts.delete(id);
    let entry = attempts.get(key);
    if (!entry || entry.until <= now) {
      entry = { count: 0, until: now + 15 * 60 * 1000 };
      attempts.set(key, entry);
    }
    if (++entry.count > 20) {
      res.setHeader(
        "Retry-After",
        String(Math.ceil((entry.until - now) / 1000)),
      );
      return res.status(429).json({
        error: "Too many attempts. Please wait 15 minutes and try again.",
      });
    }
    next();
  }
  function signedIn(req, res, user, status = 200) {
    accounts.revoke(cookieToken(req));
    res.cookie(COOKIE, accounts.createSession(user), cookie(req));
    return res.status(status).json({ user });
  }
  router.get("/session", (req, res) =>
    res.json({
      user: session(req),
      storage: "sqlite",
      workspace: "private-user",
    }),
  );
  router.get("/me", (req, res) => {
    const user = session(req);
    return user
      ? res.json({ user })
      : res.status(401).json({ error: "Please log in." });
  });
  router.post(
    "/signup",
    limit,
    wrap(async (req, res) =>
      signedIn(req, res, await accounts.signup(req.body), 201),
    ),
  );
  router.post(
    "/login",
    limit,
    wrap(async (req, res) =>
      signedIn(req, res, await accounts.login(req.body)),
    ),
  );
  router.post("/logout", (req, res) => {
    const token = cookieToken(req);
    accounts.revoke(token);
    res.clearCookie(COOKIE, { ...cookie(req), maxAge: undefined });
    req.app
      .get("causix-io")
      ?.in(`session:${hashToken(token || "")}`)
      .disconnectSockets(true);
    res.json({ ok: true });
  });
  return {
    router,
    accounts,
    session,
    requireSession(req, res, next) {
      const user = session(req);
      if (!user)
        return res
          .status(401)
          .json({ error: "Please log in to your local workspace." });
      req.user = user;
      next();
    },
    authenticateSocket(socket, next) {
      const user = session(socket.request);
      if (!user) return next(new Error("Please log in."));
      socket.data.user = user;
      socket.join(`session:${hashToken(cookieToken(socket.request))}`);
      next();
    },
    close() {
      accounts.close();
    },
  };
}
