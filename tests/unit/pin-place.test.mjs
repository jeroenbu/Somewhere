import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadNetherlands, worldAreas } from "../../src/game/locations.ts";
import { countryShapes } from "../../src/learning/countries.ts";
import { hasOutlines, loadOutlines, placeOf, stageBounds } from "../../src/formats/pin-place.ts";

const spot = (lat, lng) => {
  const { continent, country, region } = placeOf({ lat, lng });
  return [continent, country, region];
};
const real = globalThis.fetch;
const load = async () => {
  globalThis.fetch = async url => new Response(readFileSync(url));
  try { await loadOutlines(); } finally { globalThis.fetch = real; }
};

test("a pin finds its country without outlines, also outside the game and at sea", () => {
  assert.equal(hasOutlines(), false);
  assert.deepEqual(spot(47.2, 19.5), ["Europe", "HU", undefined]);
  assert.deepEqual(spot(35, 104), ["Asia", "CN", undefined]);
  assert.deepEqual(spot(30, -40), [undefined, undefined, undefined]);
  // Every country on the map has a continent, except Antarctica and scattered territories.
  const lost = countryShapes().filter(({ code, bounds: [[west, south], [east, north]] }) =>
    placeOf({ lat: (south + north) / 2, lng: (west + east) / 2 }).country === code
    && !placeOf({ lat: (south + north) / 2, lng: (west + east) / 2 }).continent).map(shape => shape.code);
  assert.deepEqual(lost.filter(code => !["AQ", "TF"].includes(code)), []);
});

test("outlines add the region and settle the border", async () => {
  await load();
  assert.deepEqual(spot(47.4979, 19.0402).slice(0, 2), ["Europe", "HU"]);
  assert.deepEqual(spot(50.85, 5.69), ["Europe", "NL", "Limburg"]);
  assert.deepEqual(spot(50.93, 5.34).slice(0, 2), ["Europe", "BE"]);
  assert.deepEqual(spot(43.318, 11.331), ["Europe", "IT", "Siena"]);
  assert.deepEqual(spot(30, -40), [undefined, undefined, undefined]);
  // Kosovo is not on the maps as a country, but it does lie in Europe.
  assert.deepEqual(spot(42.6, 21.1), ["Europe", undefined, undefined]);
  // On the water the nearest province counts.
  assert.deepEqual(spot(52.6, 5.2), ["Europe", "NL", "Noord-Holland"]);
  // Nearly every catalogued place lies in the country it belongs to.
  const sample = worldAreas.filter((_, i) => i % 12 === 0);
  const wrong = sample.filter(area => placeOf(area).country !== area.country);
  assert.ok(wrong.length <= sample.length / 100, wrong.map(area => area.country + " " + area.title).join());
});

test("a pin in a border town counts for the right side", async () => {
  await load();
  assert.deepEqual(spot(50.88205, 6.07418), ["Europe", "NL", "Limburg"]);
  const real = globalThis.fetch;
  globalThis.fetch = async url => new Response(readFileSync(url));
  const areas = await loadNetherlands().finally(() => { globalThis.fetch = real; });
  const border = areas.filter(area => area.lng > 5.98 && area.lat < 50.95);
  const wrong = border.filter(area => placeOf(area).country !== "NL");
  assert.ok(border.length > 50);
  assert.deepEqual(wrong.map(area => area.title), []);
  // Where simplified outlines overlap, the place that is asked for wins.
  const kerkrade = { lat: 50.88205, lng: 6.07418 };
  assert.equal(placeOf(kerkrade, { country: "DE" }).country, "DE");
  // Piedras Negras lies in the simplified outline of Texas, but the atlas knows better.
  const start = { lat: 28.7099, lng: -100.4707 };
  assert.equal(placeOf(start, { country: "MX" }).country, "MX");
});

test("each stage has a view of its own", async () => {
  await load();
  const italy = { continent: "Europe", country: "IT", region: "Siena" };
  const width = ({ west, east }) => east - west;
  const [europe, country, region] = ["continent", "country", "region"].map(level => stageBounds(level, italy));
  assert.ok(width(europe) > width(country) && width(country) > width(region) && width(region) > 0);
  assert.ok(width(stageBounds("region", { country: "NL", region: "Zeeland" })) < 2);
  assert.ok(stageBounds("country", { country: "SG" }));
  assert.equal(stageBounds("country", { country: "XX" }), undefined);
});
