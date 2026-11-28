// GitHub integration: connection (OAuth or personal access token), webhook verification and pull requests via Octokit.
import crypto from "node:crypto";
import { Octokit } from "@octokit/rest";
import { config } from "../config.js";
import { store } from "../store.js";
import { git } from "../lib/git.js";
import path from "node:path";
import { applyPatch } from "diff";

const silent = { debug() {}, info() {}, warn() {}, error() {} };
const client = (token) => new Octokit({ auth: token, log: silent });

/** "https://github.com/owner/repo(.git)" -> { owner, repo } or null */
export function parseRepo(url) {
  try {
    const u = new URL(url);
    if (u.hostname !== "github.com") return null;
    const [owner, repo] = u.pathname.replace(/^\/|\.git$|\/$/g, "").split("/");
    return owner && repo ? { owner, repo } : null;
  } catch {
    return null;
  }
}

/** OAuth token saved by "Connect GitHub" wins over the GITHUB_TOKEN env var. */
export async function getToken() {
  try {
    const doc = await store.get("integrations", "github");
    if (doc?.token) return doc.token;
  } catch {
    /* store not ready */
  }
  return config.githubToken || "";
}

export async function githubStatus() {
  const token = await getToken();
  const base = {
    oauthAvailable: Boolean(config.githubClientId && config.githubClientSecret),
    webhookConfigured: Boolean(config.githubWebhookSecret),
  };
  if (!token) return { connected: false, ...base };
  try {
    const { data } = await client(token).users.getAuthenticated();
    return {
      connected: true,
      login: data.login,
      avatar: data.avatar_url,
      ...base,
    };
  } catch {
    return {
      connected: false,
      error: "The saved GitHub token is no longer valid.",
      ...base,
    };
  }
}

export function oauthUrl(state) {
  if (!config.githubClientId) return null;
  const q = new URLSearchParams({
    client_id: config.githubClientId,
    scope: "repo",
    state,
    redirect_uri: `${config.publicApiUrl}/api/github/callback`,
  });
  return `https://github.com/login/oauth/authorize?${q}`;
}

export async function exchangeOAuthCode(code) {
  const res = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({
      client_id: config.githubClientId,
      client_secret: config.githubClientSecret,
      code,
    }),
  });
  const data = await res.json();
  if (!data.access_token)
    throw new Error(
      data.error_description || "GitHub did not return an access token.",
    );
  const doc = {
    id: "github",
    token: data.access_token,
    connectedAt: new Date().toISOString(),
  };
  if (await store.get("integrations", "github"))
    await store.update("integrations", "github", doc);
  else await store.insert("integrations", doc);
}

export async function disconnect() {
  if (await store.get("integrations", "github"))
    await store.update("integrations", "github", { token: "" });
}

/** Constant-time check of GitHub's X-Hub-Signature-256 header. Rejects everything when no secret is configured. */
export function verifyWebhook(rawBody, sigHeader) {
  if (!config.githubWebhookSecret || !sigHeader || !rawBody) return false;
  const expected = `sha256=${crypto.createHmac("sha256", config.githubWebhookSecret).update(rawBody).digest("hex")}`;
  const a = Buffer.from(expected);
  const b = Buffer.from(String(sigHeader));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Push the fix branch and open a DRAFT pull request. Returns { url, number, nodeId } or null when GitHub is not connected. */
export async function openPullRequest({
  repoUrl,
  repoDir,
  branch,
  baseBranch,
  title,
  body,
}) {
  const token = await getToken();
  const ref = parseRepo(repoUrl);
  if (!token || !ref) return null;
  await git(
    repoDir,
    "push",
    `https://x-access-token:${token}@github.com/${ref.owner}/${ref.repo}.git`,
    `${branch}:${branch}`,
    "--force",
  );
  const { data } = await client(token).pulls.create({
    ...ref,
    head: branch,
    base: baseBranch,
    title,
    body,
    draft: true,
  });
  return { url: data.html_url, number: data.number, nodeId: data.node_id };
}

/** Publish only the reviewed file diff on the original public revision, never the unrelated managed snapshot history. */
export async function openSnapshotPullRequest({ project, patch, scanId }) {
  const token = await getToken(),
    ref = parseRepo(project?.repoUrl);
  if (!token || !ref || !project.sourceSha)
    throw new Error(
      "Rescan the original public GitHub source before publishing a draft PR.",
    );
  const api = client(token);
  const file = path.posix.join(project.directory || "", patch.file);
  if (file.startsWith("../") || path.posix.isAbsolute(file))
    throw new Error("Invalid patch file.");
  const { data } = await api.repos.getContent({
    ...ref,
    path: file,
    ref: project.sourceSha,
  });
  if (Array.isArray(data) || data.type !== "file" || data.encoding !== "base64")
    throw new Error("GitHub did not return the original source file.");
  const original = Buffer.from(data.content, "base64").toString("utf8");
  const updated = applyPatch(original, patch.diff);
  if (updated === false)
    throw new Error(
      "The patch no longer matches the imported GitHub source. Import and scan it again.",
    );
  const branch = `${patch.branch}-${scanId}`;
  await api.git.createRef({
    ...ref,
    ref: `refs/heads/${branch}`,
    sha: project.sourceSha,
  });
  await api.repos.createOrUpdateFileContents({
    ...ref,
    path: file,
    branch,
    sha: data.sha,
    content: Buffer.from(updated).toString("base64"),
    message: `fix(${patch.bugKey}): ${patch.title.slice(0, 70)}`,
  });
  const { data: pr } = await api.pulls.create({
    ...ref,
    head: branch,
    base: project.defaultBranch || "main",
    title: `fix(${patch.bugKey}): ${patch.title.slice(0, 70)}`,
    body: `Causix proposed this independently verified patch.\n\n${patch.reason}\n\nReview intended behavior and combined changes before merging. This pull request remains a draft.`,
    draft: true,
  });
  return { url: pr.html_url, number: pr.number, nodeId: pr.node_id };
}

export async function markPullRequestReady(nodeId) {
  const token = await getToken();
  if (!token || !nodeId) return false;
  await client(token).graphql(
    "mutation($id: ID!) { markPullRequestReadyForReview(input: { pullRequestId: $id }) { pullRequest { id } } }",
    { id: nodeId },
  );
  return true;
}
