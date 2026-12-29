import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { archive, referencePrint } from "../../data/history/archive.ts";

test("Archive records have a local JPEG, attribution and coordinates", () => {
  for (const p of [...archive, referencePrint]) {
    const data = readFileSync(new URL(`../../data/history/${p.id}.jpg`, import.meta.url));
    assert.equal(data.readUInt16BE(), 0xffd8);
    assert.equal(data.readUInt16BE(data.length - 2), 0xffd9);
    assert.ok(p.credit && p.rights && p.alt && p.note);
    assert.equal(new URL(p.source).hostname, "commons.wikimedia.org");
    assert.ok(Number.isInteger(p.year) && p.year >= 1800 && p.year <= new Date().getFullYear());
    assert.ok(Math.abs(p.actual.lat) <= 90 && Math.abs(p.actual.lng) <= 180);
  }
});

test("Each location photo has a unique ID", () => {
  assert.equal(new Set(archive.map(p => p.id)).size, archive.length);
});
