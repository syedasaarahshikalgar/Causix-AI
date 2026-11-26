// Shared JSON contracts. Every agent handoff is validated against these, so each stage is testable on its own.
import { z } from "zod";

export const MAX_RETRIES = 3; // hard ceiling for the Patcher <-> Verifier loop
export const SEVERITIES = ["critical", "high", "medium", "low"];
export const BUG_TYPES = ["console-error", "uncaught-exception", "broken-link", "failed-request", "broken-image", "accessibility", "static-eslint", "static-audit"];
export const BUG_STATUSES = ["open", "localized", "patch-drafted", "verified", "failed", "ignored"];

export function normalizeGithubRepoUrl(value) {
  let s = String(value ?? "").trim();
  for (const protocol of ["https://", "http://"]) {
    const repeated = s.indexOf(protocol, 1);
    if (repeated > 0) s = s.slice(repeated);
  }
  try {
    const u = new URL(s);
    if (u.protocol === "https:" && u.hostname.toLowerCase() === "github.com") {
      const parts = u.pathname.split("/").filter(Boolean).slice(0, 2);
      if (parts.length === 2) {
        const repo = parts[1].replace(/\.git$/i, "");
        return `https://github.com/${parts[0]}/${repo}`;
      }
    }
  } catch {
    // Leave malformed values to Zod and the API error handling.
  }
  return s;
}

export const LocationSchema = z.object({
  file: z.string(),
  line: z.number().int().nullable().optional(),
  method: z.enum(["sourcemap", "stack-trace", "text-search", "route-convention", "static-analysis"]),
  confidence: z.enum(["high", "medium", "low"]),
});

// What the Explorer emits.
export const BugSchema = z
  .object({
    id: z.string(),
    key: z.string().optional(), // human id such as BUG-1001, assigned when stored
    scanId: z.string(),
    source: z.enum(["runtime", "static"]),
    type: z.enum(BUG_TYPES),
    severity: z.enum(SEVERITIES),
    title: z.string().min(1),
    description: z.string(),
    page: z.string().nullable(),
    status: z.enum(BUG_STATUSES),
    stack: z.string().nullable().optional(),
    domSnapshot: z.string().nullable().optional(),
    screenshot: z.string().nullable().optional(),
    detectedAt: z.string(),
    fingerprint: z.string(),
    location: LocationSchema.nullable().optional(),
    rootCause: z.string().nullable().optional(),
    relatedFindings: z.array(z.string()).optional(),
  })
  .passthrough();

// What the Fault Localizer emits: the same bug, enriched.
export const LocalizedBugSchema = BugSchema;

export const PatchSchema = z.object({
  file: z.string(),
  diff: z.string(),
  explanation: z.string(),
  method: z.enum(["rule", "llm"]),
});

export const VerdictSchema = z.object({
  passed: z.boolean(),
  inconclusive: z.boolean(),
  reason: z.string(),
});

export const ScanRequestSchema = z.object({
  repoUrl: z.string().url(),
  liveUrl: z.string().url().optional().or(z.literal("")),
  scope: z.enum(["full", "single", "prefix"]).default("full"),
  pathPrefix: z.string().optional(),
  maxPages: z.number().int().min(1).max(200).default(25),
  autoPr: z.boolean().default(false),
  trigger: z.string().max(80).default("manual"),
});
