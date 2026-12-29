import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { archive, thenAndNow } from "./history/archive.ts";

test("Archiefbeelden hebben een lokaal JPEG-bestand, een bron en een plaats", () => {
  for (const p of [...archive, ...thenAndNow]) {
    const data = readFileSync(new URL(`./history/${p.id}.jpg`, import.meta.url));
    assert.equal(data.readUInt16BE(), 0xffd8);
    assert.equal(data.readUInt16BE(data.length - 2), 0xffd9);
    assert.ok(p.credit && p.rights && p.alt && p.note);
    assert.equal(new URL(p.source).hostname, "commons.wikimedia.org");
    assert.ok(Number.isInteger(p.year) && p.year >= 1800 && p.year <= new Date().getFullYear());
    assert.ok(Math.abs(p.actual.lat) <= 90 && Math.abs(p.actual.lng) <= 180);
  }
});

test("De volgordepuzzel heeft een eenduidige oplossing", () => {
  assert.ok(archive.length >= 5);
  for (const items of [archive, thenAndNow]) {
    assert.equal(new Set(items.map(p => p.year)).size, items.length);
    assert.equal(new Set(items.map(p => p.id)).size, items.length);
  }
  assert.deepEqual(thenAndNow[0].actual, thenAndNow[1].actual);
});
