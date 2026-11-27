import assert from "node:assert/strict";
import test from "node:test";
import { parseCommand } from "../src/lib/voice.js";

test("voice scan accepts GitHub URLs and repository slugs", () => {
  assert.deepEqual(parseCommand("run a scan on repo acme/store"), {
    kind: "scan",
    repoUrl: "https://github.com/acme/store",
  });
  assert.deepEqual(
    parseCommand("start scan on https://github.com/acme/store/tree/main"),
    {
      kind: "scan",
      repoUrl: "https://github.com/acme/store",
    },
  );
});

test("voice scan does not accept non-GitHub or malformed repositories", () => {
  assert.notEqual(
    parseCommand("run a scan on repo https://example.com/acme/store").kind,
    "scan",
  );
  assert.notEqual(parseCommand("run a scan on repo acme").kind, "scan");
});

test("voice scan without a repository keeps opening the launcher", () => {
  assert.deepEqual(parseCommand("run a scan"), {
    kind: "navigate",
    to: "/launcher",
    say: "Opening launcher",
  });
});
