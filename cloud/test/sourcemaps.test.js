import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SourceMapGenerator } from "source-map";

process.env.LLM_PROVIDERS = "mock";
const { localize } = await import("../../backend/src/agents/localizer.js");

test("Vite bundle source maps resolve runtime errors back to original source", async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "causix-map-test-"));
  try {
    fs.mkdirSync(path.join(directory, "src"));
    fs.mkdirSync(path.join(directory, "dist/assets"), { recursive: true });
    fs.writeFileSync(
      path.join(directory, "src/cart.js"),
      "const cart = undefined;\nconsole.log(cart.total);\n",
    );
    fs.writeFileSync(
      path.join(directory, "dist/assets/app.js"),
      "console.log(void 0 .total);",
    );
    const map = new SourceMapGenerator({ file: "app.js" });
    map.addMapping({
      generated: { line: 1, column: 0 },
      source: "../../src/cart.js",
      original: { line: 2, column: 0 },
    });
    fs.writeFileSync(
      path.join(directory, "dist/assets/app.js.map"),
      map.toString(),
    );
    const bugs = await localize({
      scanId: "map-test",
      repoDir: directory,
      bugs: [
        {
          id: "bug",
          type: "uncaught-exception",
          title:
            "TypeError: Cannot read properties of undefined (reading 'total')",
          description: "Cart fails to load",
          page: "/",
          stack: "at render (https://site.test/assets/app.js:1:1)",
        },
      ],
    });
    assert.deepEqual(bugs[0].location, {
      file: "src/cart.js",
      line: 2,
      method: "sourcemap",
      confidence: "high",
    });
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
