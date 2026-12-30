import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { test } from "node:test";
import assert from "node:assert/strict";
import { areaKeys, choiceBounds, continentAreas, continentOf, countriesIn, knownChoice, knownLevel, provinces, readFavourites, toggleFavourite } from "../../src/map-choice/choice.ts";
import { selectAreas } from "../../src/game/game.ts";
import { continents, dutchAreas, worldAreas } from "../../src/game/locations.ts";

const read = name => readFileSync(new URL("../../data/" + name, import.meta.url));

test("Every World country can be reached through one continent and has regions to choose", () => {
  const reached = Object.keys(continents).flatMap(key => countriesIn("K:" + key));
  assert.equal(new Set(reached).size, reached.length);
  assert.deepEqual(reached.toSorted(), [...new Set(worldAreas.map(area => area.country))].sort());
  const { regions } = JSON.parse(gunzipSync(read("area-index.bin")));
  const withRegions = new Set(regions.map(region => region.country));
  for (const code of reached) assert.ok(code === "NL" || withRegions.has(code), code);
  assert.equal(continentOf("NL"), "K:Europe");
});

test("The province choices match the Dutch catalogue", () => {
  const areas = dutchAreas(JSON.parse(read("netherlands.json")), {});
  assert.deepEqual(provinces, [...new Set(areas.map(area => area.province))].sort());
});

test("A choice gives its area keys and what the player already knows", () => {
  const lists = [{ id: "one", name: "Trip", keys: ["C:BE", "P:Zeeland"] }];
  assert.deepEqual(areaKeys("C:NL", []), new Set());
  assert.deepEqual(areaKeys("R:IT:Toscana", []), new Set(["R:IT:Toscana"]));
  assert.deepEqual(areaKeys("L:one", lists), new Set(["C:BE", "P:Zeeland"]));
  for (const choice of ["Wereld", "K:Europe", "Wijnstreken", "L:gone"]) assert.equal(areaKeys(choice, lists), undefined);
  assert.deepEqual(["Wereld", "K:Asia", "C:FR", "P:Zeeland", "NE:BEL-3480", "R:IT:Toscana", "L:one", "Aan zee"].map(choice => knownLevel(choice)),
    ["world", "continent", "country", "region", "region", "country", "world", "world"]);
});

test("An area gives away what all of its places share", () => {
  const abroad = (country, province, continent = "Europe") => ({ province, foreign: { country, continent } });
  const zeeland = { province: "Zeeland" };
  const known = (...areas) => knownLevel("L:one", areas);
  assert.equal(known(), "world");
  assert.equal(known(zeeland, zeeland), "region");
  assert.equal(known(zeeland, { province: "Utrecht" }), "country");
  assert.equal(known(zeeland, abroad("BE", "Antwerp")), "continent");
  assert.equal(known(abroad("AR", "Córdoba", "SouthAmerica"), abroad("ES", "Córdoba")), "world");
  // A parent region with a single province leaves nothing to ask.
  const { regions } = JSON.parse(gunzipSync(read("area-index.bin")));
  const choice = key => knownLevel(key, selectAreas({ neighbourhoods: [], localities: [], regions, worldAreas }, new Set([key]), "mixed"));
  assert.deepEqual(["R:BE:Capital Region", "R:IT:Valle d'Aosta", "R:FR:Guyane française"].map(choice), ["region", "region", "region"]);
  assert.deepEqual(["R:IT:Toscana", "C:IT", "NE:BEL-3480"].map(choice), ["country", "country", "region"]);
});

test("A continent keeps one pool and frames its starting areas", () => {
  assert.equal(continentAreas("K:Asia"), continentAreas("K:Asia"));
  assert.ok(continentAreas("K:Asia").every(area => area.continent === "Asia"));
  const bounds = choiceBounds("C:NL");
  assert.ok(bounds.south > 50 && bounds.north < 54 && bounds.west > 3 && bounds.east < 8);
  assert.equal(choiceBounds("Wereld"), undefined);
  assert.equal(choiceBounds("C:SG"), undefined, "two places do not outline a country");
});

test("Favourites toggle in order and ignore damaged storage", () => {
  assert.deepEqual(toggleFavourite(["Wereld"], "C:NL"), ["Wereld", "C:NL"]);
  assert.deepEqual(toggleFavourite(["Wereld", "C:NL"], "Wereld"), ["C:NL"]);
  assert.deepEqual(readFavourites('["C:NL"]'), ["C:NL"]);
  assert.deepEqual(readFavourites('["C:NL",1,"","C:NL","K:Asia"]'), ["C:NL", "K:Asia"]);
  for (const raw of [null, "{", "{}", "[1]"]) assert.deepEqual(readFavourites(raw), []);
});

test("Only maps that exist count as a choice", () => {
  for (const choice of ["Wereld", "K:Europe", "C:NL", "P:Zeeland", "R:IT:Toscana", "NE:BEL-3480", "L:one", "Wijnstreken", "Mijn gebieden"])
    assert.ok(knownChoice(choice), choice);
  for (const choice of ["K:toString", "K:Foo", "K", "C", "C:XX", "P:Foo", "R:IT", "Oud thema", "constructor"])
    assert.ok(!knownChoice(choice), choice);
});
