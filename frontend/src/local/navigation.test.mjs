import test from "node:test";
import assert from "node:assert/strict";
import { workspaceDestination } from "./navigation.mjs";

test("primary destinations never carry a previous run into New Scan or the history list", () => {
  assert.equal(workspaceDestination("/new", "old-run"), "/new");
  assert.equal(workspaceDestination("/", "old-run"), "/new");
  assert.equal(workspaceDestination("/history", null), "/history");
  assert.equal(workspaceDestination("/settings", "old-run"), "/settings");
});
test("a run opens with Overview and old result links stay inside that run", () => {
  assert.equal(
    workspaceDestination("/history", "scan-1"),
    "/history?scan=scan-1&tab=overview",
  );
  assert.equal(
    workspaceDestination("/monitor", "scan-1"),
    "/history?scan=scan-1&tab=overview",
  );
  assert.equal(
    workspaceDestination("/findings", "scan-1"),
    "/history?scan=scan-1&tab=findings",
  );
  assert.equal(
    workspaceDestination("/fixes", "scan-1", { patch: "patch-2" }),
    "/history?scan=scan-1&tab=fixes&patch=patch-2",
  );
  assert.equal(
    workspaceDestination("/history", "scan-1", { tab: "invalid" }),
    "/history?scan=scan-1&tab=overview",
  );
});
