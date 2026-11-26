export const SEV = { critical: { variant: "crit", label: "Critical" }, high: { variant: "high", label: "High" }, medium: { variant: "med", label: "Medium" }, low: { variant: "low", label: "Low" } };
export const BUG_STATUS = {
  open: { variant: "crit", label: "Unresolved" },
  localized: { variant: "high", label: "Localized" },
  "patch-drafted": { variant: "med", label: "Patch drafted" },
  verified: { variant: "pass", label: "Verified" },
  failed: { variant: "crit", label: "Fix failed" },
  ignored: { variant: "low", label: "Ignored" },
};
export const PATCH_STATUS = {
  drafting: { variant: "high", label: "Drafting" },
  retrying: { variant: "high", label: "Retrying" },
  verified: { variant: "pass", label: "Verified" },
  "needs-review": { variant: "med", label: "Needs review" },
  failed: { variant: "crit", label: "Failed" },
  "no-patch": { variant: "low", label: "No auto-fix" },
};
export const SCAN_STATUS = {
  queued: { variant: "low", label: "Queued" },
  running: { variant: "high", label: "Running" },
  completed: { variant: "pass", label: "Completed" },
  failed: { variant: "crit", label: "Failed" },
  cancelled: { variant: "low", label: "Cancelled" },
};
export const TYPE_LABEL = {
  "console-error": "Console error", "uncaught-exception": "Exception", "broken-link": "Broken link", "failed-request": "Failed request",
  "broken-image": "Broken image", accessibility: "Accessibility", "static-eslint": "ESLint", "static-audit": "npm audit",
};

export function timeAgo(iso) {
  if (!iso) return "—";
  const s = Math.max(0, (Date.now() - new Date(iso)) / 1000);
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}
export function duration(ms) {
  if (ms == null) return "—";
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}
export const repoName = (url) => (url ?? "").replace(/^file:\/\//, "").replace(/^https?:\/\/(www\.)?github\.com\//, "").replace(/\.git$/, "");
export const clock = (iso) => new Date(iso).toLocaleTimeString([], { hour12: false });
export const loc = (l) => (l ? `${l.file}${l.line ? `:${l.line}` : ""}` : "not mapped");
