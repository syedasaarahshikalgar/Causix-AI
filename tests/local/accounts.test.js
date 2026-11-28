import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { AccountDatabase, createAccountAuth } from "../../backend/src/local/accounts.js";

const password = "Test-only Causix passphrase 2026!";
const newAccount = {
  name: "Avery Student",
  email: "avery@example.test",
  password,
  confirmPassword: password,
};
async function temporary(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "causix-accounts-"));
  try {
    await fn(path.join(dir, "accounts.sqlite"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("SQLite signup validates confirmation and stores salted password hashes, not credentials in plaintext", () =>
  temporary(async (file) => {
    const db = new AccountDatabase(file);
    try {
      await assert.rejects(
        db.signup({ ...newAccount, confirmPassword: "different" }),
        /Passwords do not match/,
      );
      await assert.rejects(
        db.signup({
          ...newAccount,
          password: "short",
          confirmPassword: "short",
        }),
        /10 characters/,
      );
      const user = await db.signup({
        ...newAccount,
        email: " AVERY@EXAMPLE.TEST ",
      });
      assert.deepEqual(Object.keys(user).sort(), ["email", "name", "uid"]);
      assert.equal(user.name, "Avery Student");
      assert.equal(user.email, "avery@example.test");
      const row = db.db.prepare("SELECT * FROM accounts").get();
      assert.notEqual(row.password_hash, password);
      assert.equal(Buffer.from(row.password_hash, "base64").length, 64);
      await assert.rejects(db.signup(newAccount), (err) => err.status === 409);
      assert.equal(
        (await db.login({ email: "AVERY@EXAMPLE.TEST", password })).uid,
        user.uid,
      );
      await assert.rejects(
        db.login({ email: user.email, password: "wrong-password" }),
        (err) => err.status === 401,
      );
      await assert.rejects(
        db.login({ email: "missing@example.test", password }),
        /Email or password is incorrect/,
      );
      assert.ok(!JSON.stringify(row).includes(password));
    } finally {
      db.close();
    }
  }));

test("opaque SQLite sessions survive restart, expire, and can be revoked", () =>
  temporary(async (file) => {
    let clock = 1000000,
      db = new AccountDatabase(file, { now: () => clock });
    const user = await db.signup(newAccount),
      token = db.createSession(user);
    assert.equal(db.session(token).uid, user.uid);
    assert.notEqual(
      db.db.prepare("SELECT token_hash FROM sessions").get().token_hash,
      token,
    );
    db.close();
    db = new AccountDatabase(file, { now: () => clock });
    try {
      assert.equal(db.session(token).email, newAccount.email);
      assert.equal(db.session(`${token}tampered`), null);
      const second = db.createSession(user);
      db.revoke(token);
      assert.equal(db.session(token), null);
      assert.ok(db.session(second));
      clock += 13 * 60 * 60 * 1000;
      assert.equal(db.session(second), null);
    } finally {
      db.close();
    }
  }));

test("previous local accounts migrate without changing passwords", () =>
  temporary(async (file) => {
    const salt = crypto.randomBytes(16),
      hash = crypto.scryptSync(password, salt, 64);
    const db = new AccountDatabase(file);
    try {
      const legacy = {
        id: "legacy-user",
        email: "legacy@example.test",
        name: "Legacy Student",
        passwordSalt: salt.toString("base64"),
        passwordHash: hash.toString("base64"),
      };
      db.importLegacy([legacy]);
      db.importLegacy([legacy]);
      assert.equal(
        db.db.prepare("SELECT count(*) AS total FROM accounts").get().total,
        1,
      );
      assert.equal(
        (await db.login({ email: legacy.email, password })).uid,
        "legacy-user",
      );
    } finally {
      db.close();
    }
  }));


test("local startup reset rejects previous sessions while preserving accounts and fresh logins", () =>
  temporary(async (file) => {
    let auth = createAccountAuth({ file });
    const user = await auth.accounts.signup(newAccount);
    const oldToken = auth.accounts.createSession(user);
    auth.close();
    auth = createAccountAuth({ file, resetSessions: true });
    try {
      assert.equal(auth.accounts.session(oldToken), null);
      const returningUser = await auth.accounts.login({ email: newAccount.email, password });
      assert.equal(returningUser.uid, user.uid);
      const newToken = auth.accounts.createSession(returningUser);
      assert.equal(auth.accounts.session(newToken).uid, user.uid);
    } finally { auth.close(); }
  }));
