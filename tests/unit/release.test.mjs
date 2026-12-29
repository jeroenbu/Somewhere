import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { build } from "vite";
import catalogue from "../../data/world.json" with { type: "json" };
import { catalogueFingerprint } from "../../src/game/version.ts";

test("World IDs must be versioned whenever the catalogue changes", () => {
  const digest = createHash("sha256").update(JSON.stringify(catalogue)).digest("hex");
  assert.equal(digest, catalogueFingerprint, "Append a new version to src/game/version.ts");
});

test("Production output excludes the Maps key even when supplied in the process environment", async () => {
  // Node's test runner isolates this file in its own process. Never read a real key.
  const marker = "test-marker-" + randomUUID();
  process.env.VITE_GOOGLE_MAPS_KEY = marker;
  const output = await build({
    logLevel: "silent", build: { write: false },
    plugins: [{ name: "check-env", configResolved(config) {
      assert.equal(config.envDir, false);
      assert.equal(config.env.VITE_GOOGLE_MAPS_KEY, undefined);
    } }],
  });
  const files = [output].flat().flatMap(bundle => bundle.output);
  assert.ok(files.some(file => file.type === "chunk"));
  for (const file of files) {
    const content = file.type === "chunk" ? file.code : file.source;
    assert.ok(!Buffer.from(content).includes(marker), file.fileName);
  }
});
