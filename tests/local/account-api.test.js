import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import express from "express";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "causix-account-api-"));
process.env.DATA_DIR = path.join(dir, "data");
process.env.WORK_DIR = path.join(dir, "work");
const { attachLocalRuntime } =
  await import("../../backend/src/local/runtime.js");

test("login protects API, screenshots and live events, and logout revokes the session", async () => {
  const app = express(),
    server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const runtime = await attachLocalRuntime(app, server);
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = (route, body, headers = {}) =>
    fetch(base + route, {
      ...(body
        ? {
            method: "POST",
            body: JSON.stringify(body),
            headers: { "Content-Type": "application/json", ...headers },
          }
        : { headers }),
    });
  const password = "Test-only Causix password 2026!";
  let socket;
  try {
    assert.equal((await request("/api/scans")).status, 401);
    assert.equal((await request("/screenshots/test.png")).status, 401);
    assert.equal(
      (await (await request("/api/auth/session")).json()).user,
      null,
    );
    const input = {
      name: "API Student",
      email: "api@example.test",
      password,
      confirmPassword: password,
    };
    assert.equal(
      (
        await request("/api/auth/signup", {
          ...input,
          confirmPassword: "different",
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await request("/api/auth/signup", input, {
          Origin: "https://unrelated.test",
        })
      ).status,
      403,
    );
    const signup = await request("/api/auth/signup", input);
    assert.equal(signup.status, 201);
    const cookie = signup.headers.get("set-cookie");
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
    const header = { Cookie: cookie.split(";")[0] };
    const firstUser = (await signup.json()).user;
    assert.equal(firstUser.name, input.name);
    const secondSignup = await request("/api/auth/signup", { ...input, name: "Second Student", email: "second@example.test" });
    const secondHeader = { Cookie: secondSignup.headers.get("set-cookie").split(";")[0] };
    assert.equal((await request("/api/personal/birthday")).status, 401);
    assert.equal((await request("/api/personal/birthday", null, header)).status, 404);
    for (const email of ["syedasaara5@gmail.com", "zain6060khan@gmail.com"]) {
      const allowed = await request("/api/auth/signup", { ...input, email });
      const allowedCookie = { Cookie: allowed.headers.get("set-cookie").split(";")[0] };
      const letter = await request("/api/personal/birthday", null, allowedCookie);
      assert.equal(letter.status, 200);
      assert.match(letter.headers.get("cache-control"), /private, no-store/);
      assert.equal(letter.headers.get("x-robots-tag"), "noindex, nofollow, noarchive");
      assert.equal((await letter.json()).name, "Saarah");
      await request("/api/auth/logout", {}, allowedCookie);
      assert.equal((await request("/api/personal/birthday", null, allowedCookie)).status, 401);
    }
    const { store, withOwner } = await import("../../backend/src/store.js");
    await store.insert("scans", { id: "legacy_unowned", status: "completed", startedAt: new Date().toISOString() });
    await withOwner(firstUser.uid, async () => {
      await store.insert("scans", { id: "scan_private", local: true, status: "completed", startedAt: new Date().toISOString() });
      await store.insert("bugs", { id: "bug_private", scanId: "scan_private" });
      await store.insert("patches", { id: "patch_private", scanId: "scan_private" });
      await store.insert("projects", { id: "project_private", sourceDir: dir });
    });
    assert.deepEqual((await (await request("/api/scans", null, header)).json()).map(s => s.id), ["scan_private"]);
    assert.deepEqual(await (await request("/api/scans", null, secondHeader)).json(), []);
    for (const route of ["/api/scans/scan_private", "/api/scans/scan_private/report", "/api/scans/scan_private/events", "/api/bugs/bug_private", "/api/patches/patch_private"]) {
      assert.equal((await request(route, null, secondHeader)).status, 404, route);
    }
    assert.equal((await request("/api/projects/preflight", { projectId: "project_private" }, secondHeader)).status, 404);
    fs.mkdirSync(path.join(dir, "data/screenshots"), { recursive: true });
    fs.writeFileSync(path.join(dir, "data/screenshots/scan_private_1.png"), "image");
    assert.equal((await request("/screenshots/scan_private_1.png", null, header)).status, 200);
    assert.equal((await request("/screenshots/scan_private_1.png", null, secondHeader)).status, 404);
    assert.equal((await request("/api/scans", null, header)).status, 200);
    assert.equal((await request("/api/auth/signup", input)).status, 409);
    assert.equal(
      (
        await request("/api/auth/login", {
          email: input.email,
          password: "wrong",
        })
      ).status,
      401,
    );
    assert.equal(
      (await request("/api/auth/login", { email: input.email, password }))
        .status,
      200,
    );
    const { createRequire } = await import("node:module");
    const { io } = createRequire(
      new URL("../../backend/package.json", import.meta.url),
    )("socket.io-client");
    const anonymous = io(base, { reconnection: false });
    const refused = await new Promise((resolve) =>
      anonymous.once("connect_error", (err) => resolve(err.message)),
    );
    anonymous.close();
    assert.match(refused, /log in/);
    socket = io(base, { extraHeaders: header, reconnection: false });
    await new Promise((resolve, reject) => {
      socket.once("connect", resolve);
      socket.once("connect_error", reject);
    });
    const { bus } = await import("../../backend/src/events.js");
    const privateEvent = new Promise(resolve => socket.once("agent", resolve));
    bus.emit("agent", { scanId: "scan_private", message: "Private activity" });
    assert.equal((await privateEvent).message, "Private activity");
    assert.equal((await fetch(base + "/api/scans/scan_private", { method: "DELETE", headers: secondHeader })).status, 404);
    assert.equal((await fetch(base + "/api/scans/scan_private", { method: "DELETE", headers: header })).status, 200);
    assert.deepEqual(await (await request("/api/scans", null, header)).json(), []);
    const removed = await (await request("/api/scans?deleted=true", null, header)).json();
    assert.equal(removed.length, 1); assert.ok(removed[0].deletedAt);
    assert.deepEqual(await (await request("/api/scans?deleted=true", null, secondHeader)).json(), []);
    for (const route of ["/api/scans/scan_private", "/api/scans/scan_private/events", "/api/bugs/bug_private", "/api/patches/patch_private", "/screenshots/scan_private_1.png"])
      assert.equal((await request(route, null, header)).status, 404, route);
    assert.equal((await request("/api/scans/scan_private/restore", {}, secondHeader)).status, 404);
    assert.equal((await request("/api/scans/scan_private/restore", {}, header)).status, 200);
    assert.equal((await request("/api/scans/scan_private", null, header)).status, 200);
    await withOwner(firstUser.uid, () => store.insert("scans", { id: "scan_active", status: "running", startedAt: new Date().toISOString() }));
    assert.equal((await fetch(base + "/api/scans/scan_active", { method: "DELETE", headers: header })).status, 409);
    const disconnected = new Promise((resolve) =>
      socket.once("disconnect", resolve),
    );
    assert.equal((await request("/api/auth/logout", {}, header)).status, 200);
    await disconnected;
    assert.equal((await request("/api/scans", null, header)).status, 401);
    assert.equal(
      (await (await request("/api/auth/session", null, header)).json()).user,
      null,
    );
    let limited = false;
    for (let i = 0; i < 21; i++) {
      const response = await request("/api/auth/login", {
        email: "invalid",
        password: "",
      });
      if (response.status === 429) {
        limited = true;
        assert.ok(response.headers.get("retry-after"));
        break;
      }
    }
    assert.equal(limited, true);
    assert.ok(fs.statSync(path.join(dir, "data/accounts.sqlite")).size > 0);
  } finally {
    socket?.close();
    await runtime.close();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
