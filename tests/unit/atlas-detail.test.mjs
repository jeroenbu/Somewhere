import { test } from "node:test";
import assert from "node:assert/strict";
import detail from "world-atlas/countries-50m.json" with { type: "json" };
import { useDetailedAtlas, countryAt, silhouette } from "../../src/learning/countries.ts";
import { worldAreas } from "../../src/game/locations.ts";

test("Detailed boundaries identify islands and reduce border errors", () => {
  assert.equal(silhouette("SG"), undefined);
  useDetailedAtlas(detail);
  assert.equal(countryAt({ lat: 35.8989, lng: 14.5146 }), "MT");
  assert.equal(countryAt({ lat: 47.141, lng: 9.521 }), "LI");
  assert.match(silhouette("SG"), /^M/);
  const wrong = worldAreas.filter(area => countryAt(area) !== area.country);
  assert(wrong.length / worldAreas.length < 0.001, wrong.length + " mismatches: " + wrong.slice(0, 10).map(p => p.title));
});
