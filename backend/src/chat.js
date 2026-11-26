// Chatbot: a read/query layer over stored scan data. It is NOT a pipeline agent.
// Answers come from the LLM when one is configured, with a deterministic fallback
// that reads the same data, so the widget is useful even with no API keys.
import { store } from "./store.js";
import { generate } from "./llm/index.js";
import { getHistory } from "./events.js";

const NO_LLM = /^No LLM provider is configured/;

async function resolveScan(scanId) {
  if (scanId) return store.get("scans", scanId);
  const scans = (await store.find("scans")).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  return scans[0] ?? null;
}

const bugLine = (b) => `${b.key} [${b.severity}] ${b.title} · page ${b.page ?? "n/a"} · status ${b.status}${b.location ? ` · ${b.location.file}${b.location.line ? `:${b.location.line}` : ""}` : ""}`;

async function buildContext(scan) {
  if (!scan) return { text: "No scans have been run yet.", bugs: [], patches: [] };
  const bugs = (await store.find("bugs", { scanId: scan.id })).sort((a, b) => ["critical", "high", "medium", "low"].indexOf(a.severity) - ["critical", "high", "medium", "low"].indexOf(b.severity));
  const patches = await store.find("patches", { scanId: scan.id });
  const stages = (scan.stages ?? []).map((s) => `${s.name}: ${s.status} (${s.detail})`).join("; ");
  const text = [
    `Scan #${scan.number} of ${scan.repoUrl}: status ${scan.status}, started ${scan.startedAt}.`,
    `Pipeline: ${stages}`,
    `Bugs (${bugs.length}):`,
    ...bugs.slice(0, 40).map((b) => `- ${bugLine(b)}${b.rootCause ? ` | root cause: ${b.rootCause}` : ""}`),
    `Patches (${patches.length}):`,
    ...patches.map((p) => `- ${p.bugKey}: ${p.status}, ${p.attempts.length} attempt(s), file ${p.file}${p.prUrl ? `, PR ${p.prUrl}` : ""}${p.attempts.at(-1)?.reason ? ` | last result: ${p.attempts.at(-1).reason}` : ""}`),
    `Recent agent activity:`,
    ...getHistory(scan.id).slice(-8).map((e) => `- ${e.agent}: ${e.message}`),
  ].join("\n");
  return { text, bugs, patches };
}

/** Deterministic answers used when no LLM is configured. */
function ruleAnswer(message, scan, { bugs, patches }) {
  const q = message.toLowerCase();
  if (!scan) return "There are no scans yet. Start one from the New scan screen and I can answer questions about the results.";
  const key = message.match(/bug-\d+/i)?.[0]?.toUpperCase();
  if (key) {
    const b = bugs.find((x) => x.key === key);
    if (!b) return `I could not find ${key} in scan #${scan.number}.`;
    const p = patches.find((x) => x.bugId === b.id);
    return [
      `${bugLine(b)}.`,
      b.rootCause ? `Root cause: ${b.rootCause}` : "",
      p ? `Fix: ${p.status} after ${p.attempts.length} attempt(s)${p.attempts.at(-1)?.reason ? ` — ${p.attempts.at(-1).reason}` : ""}` : "No fix has been generated for it yet.",
    ].filter(Boolean).join("\n");
  }
  const by = (s) => bugs.filter((b) => b.severity === s).length;
  if (/critical|worst|serious|urgent/.test(q)) {
    const crit = bugs.filter((b) => b.severity === "critical");
    return crit.length ? `There ${crit.length === 1 ? "is 1 critical bug" : `are ${crit.length} critical bugs`}:\n${crit.map((b) => `• ${bugLine(b)}`).join("\n")}` : "There are no critical bugs in the latest scan.";
  }
  if (/fix|patch|pull request|\bpr\b|verif/.test(q)) {
    if (!patches.length) return "No fixes have been generated yet for the latest scan.";
    return `${patches.length} fix(es) in scan #${scan.number}:\n${patches.map((p) => `• ${p.bugKey}: ${p.status} (${p.attempts.length} attempt${p.attempts.length === 1 ? "" : "s"})`).join("\n")}`;
  }
  if (/status|running|progress|pipeline|agent/.test(q)) {
    return `Scan #${scan.number} is ${scan.status}.\n${(scan.stages ?? []).map((s) => `• ${s.name}: ${s.status} — ${s.detail}`).join("\n")}`;
  }
  return `Scan #${scan.number} (${scan.status}) found ${bugs.length} bugs: ${by("critical")} critical, ${by("high")} high, ${by("medium")} medium, ${by("low")} low. ${bugs.filter((b) => b.status === "verified").length} are fixed and verified. Ask about a bug by its ID (for example BUG-1001), about critical issues, or about fixes.`;
}

/**
 * answer({ message, scanId?, snippet? }) -> { reply, scanId, mode }
 * With a pasted `snippet` it is a direct LLM call and never touches the pipeline.
 */
export async function answer({ message, scanId, snippet }) {
  const text = String(message ?? "").trim().slice(0, 2000);
  if (!text && !snippet) return { reply: "Ask me about a bug, a fix, or paste a code snippet to explain.", mode: "help" };

  if (snippet) {
    const code = String(snippet).slice(0, 8000);
    const reply = await generate({ system: "You are a senior engineer helping debug code. Be concise and concrete.", prompt: `${text || "Explain this code and point out likely bugs."}\n\n\`\`\`\n${code}\n\`\`\`` });
    return { reply: NO_LLM.test(reply) ? "Explaining code needs an LLM provider. Add GEMINI_API_KEY (or GROQ_API_KEY) to backend/.env and restart the backend." : reply, mode: "snippet" };
  }

  const scan = await resolveScan(scanId);
  const ctx = await buildContext(scan);
  let reply;
  try {
    reply = await generate({
      system: "You are Causix, the assistant inside an automated web QA platform. Answer ONLY from the scan data provided. If the data does not contain the answer, say so. Be concise (max ~120 words) and cite bug IDs like BUG-1001.",
      prompt: `Scan data:\n${ctx.text}\n\nQuestion: ${text}`,
    });
  } catch {
    reply = "";
  }
  if (!reply || NO_LLM.test(reply)) return { reply: ruleAnswer(text, scan, ctx), scanId: scan?.id, mode: "rules" };
  return { reply, scanId: scan?.id, mode: "llm" };
}
