// Patcher agent: proposes a minimal fix for one localized bug as a unified diff.
// Order: deterministic rule patches first (attempt 1), then the LLM (also used for retries, with the Verifier's feedback).
import fs from "node:fs";
import path from "node:path";
import { createTwoFilesPatch } from "diff";
import { emitAgent } from "../events.js";
import { generateJson, llmConfigured } from "../llm/index.js";

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const altFromSrc = (src) => path.basename(src.split("?")[0]).replace(/\.[a-z0-9]+$/i, "").replace(/[-_]+/g, " ").trim() || "image";

/** Each rule returns { content, explanation } or null. */
const RULES = {
  accessibility(bug, content) {
    const snap = bug.domSnapshot ?? "";
    if (bug.title.startsWith("Image missing alt")) {
      const src = snap.match(/src="([^"]+)"/)?.[1];
      if (!src) return null;
      const re = new RegExp(`<img(?![^>]*\\balt=)([^>]*?src="${escapeRe(src)}")`);
      if (!re.test(content)) return null;
      const alt = altFromSrc(src);
      return { content: content.replace(re, `<img alt="${alt}"$1`), explanation: `Added alt="${alt}" to the image so screen readers can describe it.` };
    }
    if (bug.title.startsWith("Form field has no label")) {
      const ph = snap.match(/placeholder="([^"]+)"/)?.[1] ?? snap.match(/name="([^"]+)"/)?.[1];
      if (!ph) return null;
      const attr = snap.includes("placeholder=") ? `placeholder="${ph}"` : `name="${ph}"`;
      const re = new RegExp(`(<(?:input|select|textarea)(?![^>]*aria-label)[^>]*?)(${escapeRe(attr)})`);
      if (!re.test(content)) return null;
      return { content: content.replace(re, `$1aria-label="${ph}" $2`), explanation: `Gave the field an accessible name with aria-label="${ph}".` };
    }
    return null;
  },
  "uncaught-exception"(bug, content, loc) {
    const prop = bug.title.match(/reading '([^']+)'/)?.[1];
    if (!prop || !loc?.line) return null;
    const lines = content.split("\n");
    const i = loc.line - 1;
    const re = new RegExp(`\\b(?!document\\b|window\\b|this\\b)([A-Za-z_$][\\w$]*)\\.${escapeRe(prop)}\\b`);
    if (!re.test(lines[i] ?? "")) return null;
    lines[i] = lines[i].replace(re, `$1?.${prop}`);
    return { content: lines.join("\n"), explanation: `The code read "${prop}" from a value that can be undefined. Optional chaining (?.) stops the crash when the value is missing.` };
  },
  "static-eslint"(bug, content, loc) {
    if (!loc?.line) return null;
    const lines = content.split("\n");
    const i = loc.line - 1;
    if (/no-debugger/.test(bug.title) && /^\s*debugger;?\s*$/.test(lines[i] ?? "")) {
      lines.splice(i, 1);
      return { content: lines.join("\n"), explanation: "Removed the leftover debugger statement." };
    }
    if (/eqeqeq/.test(bug.title) && /(?<![=!<>])(==|!=)(?!=)/.test(lines[i] ?? "")) {
      lines[i] = lines[i].replace(/(?<![=!<>])(==|!=)(?!=)/, (m) => `${m}=`);
      return { content: lines.join("\n"), explanation: "Replaced loose equality with strict equality." };
    }
    return null;
  },
};

async function viaLlm({ bug, content, attempt, previousFailure }) {
  if (!llmConfigured()) return null;
  const lines = content.split("\n");
  const at = bug.location?.line ?? 1;
  const window = lines.slice(Math.max(0, at - 25), at + 25).map((l, i) => `${Math.max(0, at - 25) + i + 1}: ${l}`).join("\n");
  const reply = await generateJson({
    system: 'You fix bugs with the smallest possible change. Reply with JSON only: {"search":"exact text copied from the file","replace":"new text","explanation":"one sentence"}. "search" must occur exactly once in the file.',
    prompt: `Bug: ${bug.title}\n${bug.description}\nRoot cause: ${bug.rootCause ?? "unknown"}\nFile: ${bug.location.file}\n\n${window}\n${previousFailure ? `\nAttempt ${attempt - 1} was rejected by the verifier: ${previousFailure}\nTry a different fix.\n` : ""}`,
  });
  if (!reply?.search || typeof reply.replace !== "string") return null;
  const first = content.indexOf(reply.search);
  if (first < 0 || content.indexOf(reply.search, first + 1) >= 0) return null;
  return { content: content.replace(reply.search, () => reply.replace), explanation: String(reply.explanation ?? "AI-proposed fix.").slice(0, 400) };
}

/** patch({ scanId, repoDir, bug, attempt, previousFailure }) -> { patch, newContent } | null */
export async function patch({ scanId, repoDir, bug, attempt = 1, previousFailure }) {
  const say = (m, level = "info") => emitAgent(scanId, "patcher", m, level);
  const file = bug.location?.file;
  if (!file) return say(`${bug.title}: no code location, nothing to patch`, "error"), null;
  let content;
  try { content = fs.readFileSync(path.join(repoDir, file), "utf8"); } catch { return say(`cannot read ${file}`, "error"), null; }

  let result = null;
  let method = "rule";
  if (attempt === 1) result = RULES[bug.type]?.(bug, content, bug.location) ?? null;
  if (!result) {
    say(`asking the language model for a fix (attempt ${attempt})`);
    result = await viaLlm({ bug, content, attempt, previousFailure });
    method = "llm";
  }
  if (!result || result.content === content) {
    say(`no automatic fix available for "${bug.title}"`, "error");
    return null;
  }
  const diff = createTwoFilesPatch(`a/${file}`, `b/${file}`, content, result.content, "", "", { context: 3 });
  say(`drafted ${method} patch for ${file}`, "ok");
  return { patch: { file, diff, explanation: result.explanation, method }, newContent: result.content };
}
