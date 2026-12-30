import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { build } from "vite";
import { worldAreas } from "../../src/game/locations.ts";
import { parentNames } from "../../src/lists.ts";
import { distinctNames } from "../../scripts/region-names.mjs";

// Regression checks for the offline catalogues in data/ and for stable
// size budgets. Budgets are byte counts, never timings, so they cannot flake.

const data = name => new URL("../../data/" + name, import.meta.url);
const readJson = name => JSON.parse(readFileSync(data(name), "utf8"));
const readShapes = name => JSON.parse(gunzipSync(readFileSync(data(name))));
const byteSize = name => readFileSync(data(name)).length;

const KINDS = ["city", "town", "edge", "road"];
// cityZone() in src/game/game.ts produces a centre plus four offset anchors.
const CITY_ZONE_ANCHORS = 5;
// Byte budgets with headroom over the committed data; see docs/data-quality.md.
const SEARCH_INDEX_BUDGET = 256 * 1024;
const WORLD_CATALOGUE_BUDGET = 384 * 1024;
const BUILD_CODE_BUDGET = 768 * 1024;
const BUILD_CHUNK_BUDGET = 320 * 1024;
const BUILD_HTML_BUDGET = 8 * 1024;

const world = readJson("world.json");
const regions = readShapes("regions.bin");
const index = readShapes("area-index.bin");
const localities = readShapes("localities.bin");
const netherlands = readJson("netherlands.json");
const boundaries = readShapes("nl-boundaries.bin");

test("World catalogue groups and points are unique, valid and cover every country", () => {
  const groups = new Set();
  const rows = new Set();
  const coords = new Map();
  const kindsByCountry = new Map();
  const continents = new Set();
  let points = 0;
  for (const group of world) {
    const key = group.country + "|" + group.kind;
    assert.ok(!groups.has(key), "duplicate group " + key);
    groups.add(key);
    assert.ok(KINDS.includes(group.kind), "unknown kind " + group.kind);
    assert.match(group.country, /^[A-Z]{2}$/);
    continents.add(group.continent);
    if (!kindsByCountry.has(group.country)) kindsByCountry.set(group.country, new Set());
    kindsByCountry.get(group.country).add(group.kind);
    for (const [title, lat, lng] of group.points) {
      points++;
      assert.ok(typeof title === "string" && title.trim(), "empty title in " + key);
      assert.ok(Number.isFinite(lat) && Number.isFinite(lng), "invalid coordinates for " + title);
      assert.ok(Math.abs(lat) <= 90 && Math.abs(lng) <= 180, "out-of-range coordinates for " + title);
      const row = [title, lat, lng].join("|");
      assert.ok(!rows.has(group.country + "|" + row), "duplicate point " + row + " in " + group.country);
      rows.add(group.country + "|" + row);
      const coord = group.country + "|" + lat + "," + lng;
      assert.ok(!coords.has(coord), "duplicate coordinates " + coord + " (" + coords.get(coord) + ")");
      coords.set(coord, title);
    }
  }
  assert.deepEqual([...continents].sort(),
    ["Africa", "Asia", "Europe", "NorthAmerica", "Oceania", "SouthAmerica"]);
  assert.ok(points >= 3000, "too few world points: " + points);
  assert.ok(kindsByCountry.size >= 50, "too few world countries: " + kindsByCountry.size);
  for (const [country, kinds] of kindsByCountry) {
    assert.ok(kinds.has("city") || kinds.has("town"), country + " has no city or town");
  }
});

test("Offline region and locality anchors only reference existing catalogue entries", () => {
  const codes = new Set(netherlands.flatMap(group => group.areas.map(([code]) => code)));
  for (const region of regions) {
    assert.match(region.id, /^NE:[A-Z0-9+?-]+$/, "invalid region id " + region.id);
    assert.match(region.country, /^[A-Z]{2}$/);
    assert.ok(Array.isArray(region.ids), region.id);
    for (const id of region.ids) {
      assert.ok(Number.isInteger(id) && id >= 0 && id < worldAreas.length,
        "region " + region.id + " references missing world area " + id);
    }
  }
  assert.equal(new Set(regions.map(r => r.id)).size, regions.length, "duplicate region ids");
  for (const region of index.regions) {
    for (const id of region.ids) {
      assert.ok(Number.isInteger(id) && id >= 0 && id < worldAreas.length,
        "index region " + region.id + " references missing world area " + id);
    }
    for (const [key, anchorIndexes] of Object.entries(region.anchors ?? {})) {
      assert.ok(region.ids.includes(Number(key)),
        "index region " + region.id + " has an anchor for unlisted area " + key);
      assert.ok(Array.isArray(anchorIndexes) && anchorIndexes.length, "empty anchor list in " + region.id);
      for (const i of anchorIndexes) {
        assert.ok(Number.isInteger(i) && i >= 0 && i < CITY_ZONE_ANCHORS,
          "anchor index " + i + " out of range in " + region.id);
      }
    }
  }
  assert.equal(new Set(index.regions.map(r => r.id)).size, index.regions.length, "duplicate index region ids");
  for (const town of [...localities, ...index.localities]) {
    assert.match(town.id, /^BAG:\d+$/, "invalid locality id " + town.id);
    for (const code of town.codes) {
      assert.ok(codes.has(code), "locality " + town.id + " references unknown neighbourhood " + code);
    }
  }
  assert.equal(new Set(localities.map(t => t.id)).size, localities.length, "duplicate locality ids");
  assert.equal(new Set(index.localities.map(t => t.id)).size, index.localities.length, "duplicate index locality ids");
  for (const town of localities) {
    assert.ok(Array.isArray(town.boundary) && town.boundary.length, "missing boundary for " + town.id);
    for (const ring of town.boundary) {
      assert.ok(Array.isArray(ring) && ring.length >= 6 && ring.length % 2 === 0, "malformed ring in " + town.id);
    }
  }
  const boundaryKeys = new Set(Object.keys(boundaries));
  assert.deepEqual(boundaryKeys, codes, "neighbourhood boundaries and catalogue codes drifted apart");
});

test("Every playable country and continent is reachable through the region index", () => {
  const worldCountries = new Set(world.map(group => group.country));
  const regionCountries = new Set(regions.map(region => region.country));
  assert.deepEqual(regionCountries, new Set([...worldCountries].filter(c => c !== "NL")),
    "region index does not cover exactly the non-Dutch world countries");
  const covered = new Set(regions.flatMap(region => region.ids));
  const byCountry = new Map();
  world.forEach((group, id) => {
    if (!byCountry.has(group.country)) byCountry.set(group.country, []);
    byCountry.get(group.country).push(id);
  });
  let uncovered = 0;
  for (const [country, ids] of byCountry) {
    if (country === "NL") continue;
    assert.ok(ids.some(id => covered.has(id)), country + " has no reachable world area");
    uncovered += ids.filter(id => !covered.has(id)).length;
  }
  const nonDutch = [...byCountry].filter(([country]) => country !== "NL")
    .reduce((n, [, ids]) => n + ids.length, 0);
  assert.ok(uncovered <= nonDutch / 100, "too many unreachable world areas: " + uncovered);
  const regionContinents = new Set(regions.map(region => region.continent));
  for (const group of world) assert.ok(regionContinents.has(group.continent) || group.country === "NL");
});

test("Every region has a name of its own within its country in every language", () => {
  for (const [i, code] of ["nl", "en", "de", "fr"].entries()) {
    const language = i + 1;
    const owners = new Map(index.regions.filter(region => region.parent).map(({ country, parent }) =>
      [country + "|" + (parentNames[parent]?.[language] ?? parent), parent]));
    for (const region of index.regions) {
      const name = region.country + "|" + region.names[language];
      assert.ok(region.names[language], region.id + " has no name in " + code);
      assert.ok(!owners.has(name), code + " " + name + " names both " + owners.get(name) + " and " + region.id);
      owners.set(name, region.id);
    }
  }
});

test("Only a city and its surroundings share a catalogue name, the answer to the region question", () => {
  for (const [name, rows] of Map.groupBy(index.regions, region => region.country + "|" + region.names[0])) {
    assert.ok(rows.length === 1 || rows.length === 2 && rows.some(region => / \(stad\)$/.test(region.names[1])),
      name + " names " + rows.map(region => region.id).join(" and "));
  }
});

test("Repeated region names gain a city label or fall back to the catalogue name", () => {
  const names = distinctNames([
    { code: "A", country: "IE", type: "County", names: ["Cork", "Cork", "Cork", "Cork", "Cork"] },
    { code: "B", country: "IE", type: "City", names: ["Cork", "Cork", "Cork", "Cork", null] },
    { code: "C", country: "LV", type: "Municipality", names: ["Apes", "Valmiera", "Valmiera", "Apes", "Valmiera"] },
    { code: "D", country: "LV", type: "Municipality", names: ["Raunas", "Valmiera", "Valmiera", "Raunas", "Valmiera"] },
    { code: "E", country: "ES", type: "City", names: ["Cork", "Cork", "Cork", "Cork", "Cork"] },
    { code: "SRB-833", country: "RS", type: "District", names: ["Pomoravski", "Rasina", "Rasina", "Okrug Rasina", "Rasina"] },
    { code: "GBR-2108", country: "GB", names: ["Halton", "Halton", "Halton", "Halton", "Halton"] },
  ]);
  assert.deepEqual(names, [
    Array(5).fill("Cork"), ["Cork", "Cork (stad)", "Cork (city)", "Cork (Stadt)", "Cork (ville)"],
    Array(5).fill("Apes"), Array(5).fill("Raunas"), Array(5).fill("Cork"),
    ["Rasinski", "Rasina", "Rasina", "Okrug Rasina", "Rasina"], Array(5).fill("Wirral"),
  ]);
});

test("Search data stays within its size and entry budget", () => {
  assert.ok(byteSize("area-index.bin") <= SEARCH_INDEX_BUDGET,
    "area-index.bin is " + byteSize("area-index.bin") + " bytes, budget " + SEARCH_INDEX_BUDGET);
  assert.ok(byteSize("world.json") <= WORLD_CATALOGUE_BUDGET,
    "world.json is " + byteSize("world.json") + " bytes, budget " + WORLD_CATALOGUE_BUDGET);
  assert.ok(index.localities.length >= 2400, "too few indexed localities: " + index.localities.length);
  assert.ok(index.regions.length >= 1000, "too few indexed regions: " + index.regions.length);
});

test("Build assets stay within their size budget", async () => {
  // Build in memory like tests/unit/release.test.mjs: CI runs tests before
  // `npm run build`, so dist/ is not available here. Byte sizes only.
  const output = await build({ logLevel: "silent", build: { write: false } });
  const files = [output].flat().flatMap(bundle => bundle.output);
  const code = files.filter(file => /\.(js|css)$/.test(file.fileName));
  const size = file => file.type === "chunk" ? Buffer.byteLength(file.code) : Buffer.byteLength(file.source);
  assert.ok(code.length > 0, "no script or style output");
  const total = code.reduce((sum, file) => sum + size(file), 0);
  const largest = Math.max(...code.map(size));
  assert.ok(total <= BUILD_CODE_BUDGET,
    "total script and style output is " + total + " bytes, budget " + BUILD_CODE_BUDGET);
  assert.ok(largest <= BUILD_CHUNK_BUDGET,
    "largest chunk is " + largest + " bytes, budget " + BUILD_CHUNK_BUDGET);
  const html = files.find(file => file.fileName.endsWith(".html"));
  assert.ok(html && size(html) <= BUILD_HTML_BUDGET, "index.html exceeds " + BUILD_HTML_BUDGET + " bytes");
});
