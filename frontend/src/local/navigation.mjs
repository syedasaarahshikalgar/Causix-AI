const RUN_SECTIONS = {
  "/monitor": "overview",
  "/overview": "overview",
  "/findings": "findings",
  "/explorer": "findings",
  "/fixes": "fixes",
  "/patches": "fixes",
};
export const RUN_TABS = ["overview", "findings", "fixes"];

// Keep old finding/patch links working while every result lives inside its run.
export function workspaceDestination(page, scanId, extra = {}) {
  if (page === "/" || page === "/new") return "/new";
  if (["/settings", "/github", "/deployment"].includes(page))
    return "/settings";
  if (page !== "/history" && !RUN_SECTIONS[page]) return "/new";
  if (!scanId) return "/history";
  const tab =
    RUN_SECTIONS[page] ||
    (RUN_TABS.includes(extra.tab) ? extra.tab : "overview");
  const query = new URLSearchParams({ scan: scanId, tab });
  if (tab === "fixes" && extra.patch) query.set("patch", extra.patch);
  return `/history?${query}`;
}
