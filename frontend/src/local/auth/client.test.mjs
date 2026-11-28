import test from "node:test";
import assert from "node:assert/strict";
import { safeReturnPath } from "./client.mjs";

test("login redirects preserve workspace deep links and reject external destinations", () => {
  assert.equal(
    safeReturnPath("/history?scan=scan-1&tab=fixes"),
    "/history?scan=scan-1&tab=fixes",
  );
  assert.equal(safeReturnPath("/settings"), "/settings");
  assert.equal(safeReturnPath("/saarah/birthday/wish"), "/saarah/birthday/wish");
  assert.equal(safeReturnPath("/saarah/birthday/wish/../../new"), "/new");
  assert.equal(safeReturnPath("/findings?scan=old-run"), "/findings?scan=old-run");
  for (const value of [
    "https://other.test",
    "//other.test",
    "/login",
    "/new/../../other",
    "javascript:alert(1)",
    null,
  ])
    assert.equal(safeReturnPath(value), "/new");
});

test("account requests use same-origin cookies and reject malformed server responses", async () => {
  const { accountRequest } = await import("./client.mjs");
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (url, options) => {
      assert.equal(url, "/api/auth/session");
      assert.equal(options.credentials, "same-origin");
      return new Response(JSON.stringify({ user: null }), { status: 200 });
    };
    assert.deepEqual(await accountRequest("session"), { user: null });
    globalThis.fetch = async () =>
      new Response("<html>Wrong server</html>", { status: 200 });
    await assert.rejects(
      accountRequest("session"),
      /Account service unavailable/,
    );
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ ok: true }), { status: 200 });
    await assert.rejects(accountRequest("session"), /unexpected response/);
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({ error: "Email or password is incorrect." }),
        { status: 401 },
      );
    await assert.rejects(
      accountRequest("login", {
        email: "example@test.local",
        password: "test-only",
      }),
      /Email or password/,
    );
  } finally {
    globalThis.fetch = original;
  }
});

test('logout requires confirmation, accepts an expired session, and bounds a stalled request', async () => {
  const { accountRequest } = await import('./client.mjs');
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (url, options) => {
      assert.equal(url, '/api/auth/logout');
      assert.equal(options.method, 'POST');
      assert.equal(options.credentials, 'same-origin');
      assert.equal(options.cache, 'no-store');
      assert.ok(options.signal instanceof AbortSignal);
      return Response.json({ ok: true });
    };
    assert.deepEqual(await accountRequest('logout', {}), { ok: true });
    globalThis.fetch = async () => Response.json({ error: 'Session expired' }, { status: 401 });
    assert.deepEqual(await accountRequest('logout', {}), { ok: true });
    globalThis.fetch = async () => Response.json({ user: null });
    await assert.rejects(accountRequest('logout', {}), /not confirmed/);
    globalThis.fetch = async () => Response.json({ error: 'Storage unavailable' }, { status: 503 });
    await assert.rejects(accountRequest('logout', {}), /Storage unavailable/);
    globalThis.fetch = async () => { throw new DOMException('Request timed out', 'TimeoutError'); };
    await assert.rejects(accountRequest('logout', {}), /Signing out took too long/);
  } finally { globalThis.fetch = original; }
});
