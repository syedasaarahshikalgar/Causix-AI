import test from "node:test";
import assert from "node:assert/strict";
import { zipSync, strToU8 } from "fflate";
import {
  createHandler,
  makeSession,
  hasSession,
  repoSlug,
  validateScan,
  settings,
  decodeReport,
} from "../service.js";

const env = {
  GITHUB_TOKEN: "test-token",
  CAUSIX_GITHUB_REPO: "student/causix",
  CAUSIX_ACCESS_PASSWORD: "a-long-test-password",
  CAUSIX_ALLOWED_REPOS: "student/store",
};
const cfg = settings(env);
const headers = {
  host: "causix.test",
  origin: "https://causix.test",
  cookie: `causix_session=${makeSession(cfg)}`,
};
const githubRun = {
  id: 42,
  run_number: 1,
  display_title: "Causix | sample | abc123",
  path: ".github/workflows/causix-scan.yml",
  status: "completed",
  conclusion: "success",
  html_url: "https://github.com/student/causix/actions/runs/42",
};
async function request(
  handler,
  path,
  { method = "GET", body, customHeaders = headers } = {},
) {
  const result = { headers: {}, status: 200 };
  const res = {
    setHeader(k, v) {
      result.headers[k] = v;
    },
    status(code) {
      result.status = code;
      return this;
    },
    json(data) {
      result.body = data;
      return this;
    },
  };
  await handler(
    { url: `/api/${path}`, method, body, headers: customHeaders },
    res,
  );
  return result;
}

test("configuration never returns secrets, and protected routes require an unexpired signed session", async () => {
  const handler = createHandler({
    env,
    fetcher: () => {
      throw new Error("must not call GitHub");
    },
  });
  const config = await request(handler, "config", { customHeaders: {} });
  assert.equal(config.body.authenticated, false);
  assert.equal(JSON.stringify(config.body).includes(env.GITHUB_TOKEN), false);
  assert.equal(config.body.repository, null);
  assert.equal(
    (await request(handler, "runs", { customHeaders: {} })).status,
    401,
  );
  assert.equal(hasSession({ headers }, cfg), true);
  assert.equal(
    hasSession(
      {
        headers: {
          cookie: `causix_session=${makeSession(cfg, Date.now() - 13 * 3600000)}`,
        },
      },
      cfg,
    ),
    false,
  );
  assert.equal(
    hasSession({ headers: { cookie: "causix_session=123.forged" } }, cfg),
    false,
  );
});

test("login sets HttpOnly cookie; wrong passwords and cross-origin mutations fail", async () => {
  const handler = createHandler({ env });
  assert.equal(
    (
      await request(handler, "session", {
        method: "POST",
        body: { password: "wrong" },
      })
    ).status,
    401,
  );
  const login = await request(handler, "session", {
    method: "POST",
    body: { password: env.CAUSIX_ACCESS_PASSWORD },
  });
  assert.equal(login.status, 200);
  assert.match(login.headers["Set-Cookie"], /HttpOnly; SameSite=Strict/);
  assert.equal(
    (
      await request(handler, "runs", {
        method: "POST",
        body: {},
        customHeaders: { ...headers, origin: "https://other.test" },
      })
    ).status,
    403,
  );
});

test("scan requests restrict repositories, page count, project adapters and paths", () => {
  assert.equal(
    repoSlug("https://github.com/student/store.git"),
    "student/store",
  );
  assert.throws(() => repoSlug("https://evil.test/student/store"));
  assert.throws(() => validateScan({ repository: "outsider/app" }, cfg));
  assert.throws(() =>
    validateScan({ repository: "sample", maxPages: 11 }, cfg),
  );
  assert.throws(() =>
    validateScan({ repository: "student/store", directory: "../outside" }, cfg),
  );
  assert.throws(() =>
    validateScan({ repository: "student/store", adapter: "arbitrary" }, cfg),
  );
  assert.deepEqual(
    validateScan(
      { repository: "sample", adapter: "vite", directory: "ignored" },
      cfg,
    ),
    { repository: "sample", adapter: "static", directory: "", maxPages: 5 },
  );
});

test("dispatch sends bounded workflow inputs, and prevents a second active scan", async () => {
  const calls = [];
  let running = false;
  const handler = createHandler({
    env,
    fetcher: async (url, options) => {
      calls.push({ url, options });
      if (url.endsWith("/dispatches"))
        return new Response(null, { status: 204 });
      return Response.json({
        workflow_runs: running ? [{ status: "queued" }] : [],
      });
    },
  });
  const response = await request(handler, "runs", {
    method: "POST",
    body: { repository: "sample", maxPages: 3 },
  });
  assert.equal(response.status, 202);
  const dispatched = JSON.parse(calls.at(-1).options.body);
  assert.equal(dispatched.inputs.max_pages, "3");
  assert.equal(dispatched.inputs.adapter, "static");
  assert.equal(dispatched.ref, "main");
  running = true;
  assert.equal(
    (
      await request(handler, "runs", {
        method: "POST",
        body: { repository: "sample" },
      })
    ).status,
    409,
  );
});

test("report retrieval downloads the matching artifact without forwarding credentials to its signed URL", async () => {
  const report = { version: 1, bugs: [], patches: [], status: "completed" };
  const archive = zipSync({ "report.json": strToU8(JSON.stringify(report)) });
  const handler = createHandler({
    env,
    fetcher: async (url, options) => {
      if (url.endsWith("/runs/42")) return Response.json(githubRun);
      if (url.endsWith("/artifacts"))
        return Response.json({
          artifacts: [{ id: 7, name: "causix-report-42", expired: false }],
        });
      if (url.endsWith("/7/zip"))
        return new Response(null, {
          status: 302,
          headers: { location: "https://signed.test/report.zip" },
        });
      assert.equal(url, "https://signed.test/report.zip");
      assert.equal(options.headers, undefined);
      return new Response(archive);
    },
  });
  const result = await request(handler, "runs/42/report");
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.report, report);
  assert.throws(() => decodeReport(zipSync({ "other.json": strToU8("{}") })));
  assert.throws(() =>
    decodeReport(zipSync({ "report.json": strToU8('{"version":9}') })),
  );
});

test("running scans return pending; unrelated workflows and missing artifacts are rejected", async () => {
  let run = { ...githubRun, status: "in_progress" };
  const handler = createHandler({
    env,
    fetcher: async (url) =>
      Response.json(url.endsWith("/artifacts") ? { artifacts: [] } : run),
  });
  assert.equal((await request(handler, "runs/42/report")).status, 202);
  run = githubRun;
  assert.equal((await request(handler, "runs/42/report")).status, 404);
  run = { ...githubRun, path: ".github/workflows/other.yml" };
  assert.equal((await request(handler, "runs/42/report")).status, 404);
});
