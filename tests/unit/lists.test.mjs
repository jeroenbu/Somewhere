import { test } from "node:test";
import assert from "node:assert/strict";
import { readLists, updateLists, searchIndex, searchLists } from "../../src/lists.ts";

const first = { id: "1", name: "Coast", keys: ["P:Friesland"] };
const old = { id: "2", name: "Historic", keys: ["BU-retired", "P:Utrecht"] };
const next = { id: "3", name: "South", keys: ["C:IT"] };
const snapshot = (...rows) => readLists(JSON.stringify(rows));

test("Unavailable keys and malformed rows survive edits to readable lists", () => {
  const invalid = { id: "bad", name: 7, keys: false };
  const data = snapshot(first, invalid, old, null);
  assert.deepEqual(data.lists, [first, old]);
  assert.deepEqual(updateLists(data, undefined, next), [first, invalid, old, null, next]);
  assert.deepEqual(updateLists(data, first), [invalid, old, null]);
  const renamed = { ...old, name: "Old region" };
  assert.deepEqual(updateLists(data, old, renamed), [first, invalid, null, renamed]);
  assert.deepEqual(snapshot(first, first, old).lists, [old]);
  assert.throws(() => readLists("{"));
  assert.throws(() => readLists("{}"));
  assert.throws(() => readLists("null"));
  assert.deepEqual(readLists(null).lists, []);
});

test("List edits reconcile other tabs and reject stale edits, deletes and new name collisions", () => {
  const changed = { ...first, name: "Renamed elsewhere" };
  const latest = snapshot(changed, old);
  assert.deepEqual(updateLists(latest, undefined, next), [changed, old, next]);
  assert.deepEqual(updateLists(latest, old), [changed]);
  assert.equal(updateLists(latest, first, { ...first, keys: ["P:Utrecht"] }), "conflict");
  assert.equal(updateLists(latest, first), "conflict");
  assert.equal(updateLists(snapshot(old), first, changed), "conflict");
  assert.equal(updateLists(latest, undefined, { ...next, name: "renamed ELSEWHERE" }), "duplicate");
});

test("Area search limits results while preserving the original stable ranking and localized names", () => {
  const rows = new Map(Array.from({ length: 40 }, (_, i) =>
    [String(i), searchIndex("Region " + i, "Ámsterdam", "NL")]));
  rows.set("sub", searchIndex("Amsterdam South", "", "NL"));
  rows.set("translated", searchIndex("Ámsterdão", "", "NL", undefined, [null, "Amsterdam"]));
  rows.set("exact", searchIndex("Amsterdam", "", "NL"));
  rows.set("alias", searchIndex("Friesland", "", "NL", "Fryslân"));
  const hits = searchLists(rows, new Set(["0"]), " ÁMSTERDAM ");
  assert.deepEqual(hits, ["exact", "translated", "sub", "1", "2", "3", "4", "5", "6", "7", "8", "9"]);
  assert.deepEqual(searchLists(rows, new Set(), "fryslan"), ["alias"]);
  assert.deepEqual(searchLists(rows, new Set(), "nowhere"), []);
  assert.equal(searchLists(rows, new Set(), "  "), undefined);
});
