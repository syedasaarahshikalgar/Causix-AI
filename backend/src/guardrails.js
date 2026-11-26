// Explicit agent guardrails, enforced in code (not just promised in a prompt).
import { config } from "./config.js";

const READ_ONLY = new Set(["GET", "HEAD", "OPTIONS"]);

/** True when a request would change server state. The crawler aborts these, so it can never submit a payment or delete data. */
export const isDestructive = (method) => config.guardrails.blockDestructive && !READ_ONLY.has(method.toUpperCase());

/** Minimal robots.txt parser: Disallow/Allow rules for "*" (longest match wins). */
export function parseRobots(text) {
  const rules = [];
  let applies = false;
  for (const raw of text.split("\n")) {
    const line = raw.split("#")[0].trim();
    const [k, ...rest] = line.split(":");
    const v = rest.join(":").trim();
    if (/^user-agent$/i.test(k)) applies = v === "*";
    else if (applies && /^(dis)?allow$/i.test(k) && v) rules.push({ allow: /^allow$/i.test(k), path: v });
  }
  return rules;
}

export function robotsAllows(rules, pathname) {
  const hit = rules.filter((r) => pathname.startsWith(r.path.replace(/\*$/, ""))).sort((a, b) => b.path.length - a.path.length)[0];
  return !hit || hit.allow;
}

/** Spaces navigations so the crawler stays under maxRequestsPerMinute. */
export function createRateLimiter() {
  let next = 0;
  return async () => {
    const gap = 60000 / Math.max(1, config.guardrails.maxRequestsPerMinute);
    const wait = Math.max(0, next - Date.now());
    next = Math.max(next, Date.now()) + gap;
    if (wait) await new Promise((r) => setTimeout(r, wait));
  };
}
