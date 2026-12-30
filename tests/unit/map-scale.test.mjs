import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { test } from "node:test";
import assert from "node:assert/strict";
import { halfScoreOf, listBounds, mainland, selectAreas } from "../../src/game/game.ts";
import { dutchAreas, worldAreas } from "../../src/game/locations.ts";
import { scaleBounds } from "../../src/map-choice/choice.ts";

const data = file => new URL("../../data/" + file, import.meta.url);
const shapes = file => JSON.parse(gunzipSync(readFileSync(data(file))));
const regions = shapes("regions.bin");
const catalogue = { worldAreas, regions, localities: [],
  neighbourhoods: dutchAreas(JSON.parse(readFileSync(data("netherlands.json"))), shapes("nl-boundaries.bin")) };
const scale = (choice, ...keys) => halfScoreOf(scaleBounds(choice, keys, selectAreas(catalogue, new Set(keys), "mixed")));
const region = name => regions.find(row => row.names.includes(name)).id;

test("small islands far off do not stretch the scale of a map", () => {
  for (const [name, low, high] of [["Valparaíso", 5, 25], ["Western Cape", 25, 50], ["Hawaii", 20, 50], ["Tokyo", 3, 15], ["Colima", 5, 10], ["Baleares", 12, 18],
    // Its one catalogued place lies on the other coast than its roads.
    ["Puducherry", 25, 60]]) {
    const half = scale(region(name), region(name));
    assert.ok(half >= low && half <= high, name + " " + half);
  }
  const square = (x, size) => [x, 0, x + size, 0, x + size, size, x, size];
  assert.deepEqual(mainland([square(9000, 10), square(0, 100)]), [square(0, 100)]);
  // Two islands next to each other are both the map. Far away, only a place to find keeps one.
  assert.equal(mainland([square(0, 100), square(150, 100)]).length, 2);
  const [near, far] = [{ lat: .005, lng: .005 }, { lat: .005, lng: .905 }];
  assert.equal(mainland([square(0, 1000), square(90000, 1000)], [near, near]).length, 1);
  assert.equal(mainland([square(0, 1000), square(90000, 1000)], [near, far]).length, 2);
});

test("a country has one scale, chosen on its own or within a saved area", () => {
  for (const country of ["C:FR", "C:NL", "C:ES"]) assert.equal(scale("L:x", country), scale(country), country);
  const both = scale("L:x", "C:NL", "C:FR");
  assert.ok(both > scale("C:FR") && both < 250, String(both));
  assert.ok(scale("L:x", "P:Friesland") < scale("C:NL"));
  assert.ok(scale("L:x", "P:Friesland", "C:FR") > scale("C:FR"));
  // Themes and the World have no frame of their own.
  assert.equal(scaleBounds("Wereld"), undefined);
  assert.equal(listBounds([]).west, Infinity);
});
