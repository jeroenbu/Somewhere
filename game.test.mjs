import { test } from "node:test";
import assert from "node:assert/strict";
import { chronological, dailyIndex, distance, draw, withinRadius, yearDifference } from "./game.ts";
import { pools } from "./locations.ts";

for (const [region, pool] of Object.entries(pools)) {
  test(`${region} heeft unieke, geldige startpunten voor een volledig potje`, () => {
    assert.equal(new Set(pool.map(({ lat, lng }) => [lat, lng].join())).size, pool.length);
    for (const { lat, lng, title, clue, country, province } of pool) {
      assert.ok(title && clue && country);
      if (region === "Nederland") assert.ok(province);
      assert.ok(Math.abs(lat) <= 90 && Math.abs(lng) <= 180);
    }
    assert.equal(new Set(draw(pool, 5)).size, 5);
  });
}
test("Afstanden in km, ook rond de datumgrens en bij tegenvoeters", () => {
  const origin = { lat: 0, lng: 0 };
  assert.equal(distance(origin, origin), 0);
  assert.equal(Math.round(distance(origin, { lat: 0, lng: 180 })), 20015);
  assert.equal(
    Math.round(distance({ lat: 0, lng: 179 }, { lat: 0, lng: -179 })),
    222,
  );
  assert.equal(
    Math.round(distance({ lat: 52.37, lng: 4.9 }, { lat: 48.86, lng: 2.35 })),
    430,
  );
});
test("Trekking zonder herhaling laat de oorspronkelijke kaart intact", () => {
  const pool = [1, 2, 3, 4];
  assert.equal(new Set(draw(pool, 3)).size, 3);
  assert.deepEqual(pool, [1, 2, 3, 4]);
  assert.throws(() => draw(pool, 5));
});

test("De dagopgave wisselt om 00.00 UTC en loopt rond", () => {
  assert.equal(dailyIndex(3, new Date("1970-01-03T23:59:59Z")), 2);
  assert.equal(dailyIndex(3, new Date("1970-01-04T00:00:00Z")), 0);
  assert.equal(dailyIndex(3, new Date("1970-01-04T01:00:00+01:00")), 0);
  assert.throws(() => dailyIndex(0));
});
test("De cirkel omvat de grens en overspant de datumgrens", () => {
  const a = { lat: 0, lng: 179 };
  const b = { lat: 0, lng: -179 };
  assert.ok(withinRadius(a, b, distance(a, b)));
  assert.ok(!withinRadius(a, b, 220));
});
test("Jaarafwijking en chronologie laten de aangeboden volgorde intact", () => {
  const dates = [{ year: 1920 }, { year: 1880 }];
  assert.deepEqual(chronological(dates), [dates[1], dates[0]]);
  assert.equal(dates[0].year, 1920);
  assert.equal(yearDifference(1880, 1920), 40);
  assert.equal(yearDifference(1920, 1880), 40);
  assert.equal(yearDifference(1920, 1920), 0);
});
