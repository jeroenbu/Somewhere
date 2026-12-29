import { test } from "node:test";
import assert from "node:assert/strict";
import { Ballot, addScore, scoreAnswer, validAnswer, chronological, dailyIndex, distance, draw, withinRadius, yearDifference } from "./game.ts";
import { pools } from "./locations.ts";

for (const [region, pool] of Object.entries(pools)) {
  test(`${region} has unique and valid starting points for a full game`, () => {
    assert.equal(new Set(pool.map(({ lat, lng }) => [lat, lng].join())).size, pool.length);
    for (const { lat, lng, title, clue, country, province } of pool) {
      assert.ok(title && clue && country);
      if (region === "Nederland") assert.ok(province);
      assert.ok(Math.abs(lat) <= 90 && Math.abs(lng) <= 180);
    }
    assert.equal(new Set(draw(pool, 5)).size, 5);
  });
}
test("Distances in km across the date line and between antipodes", () => {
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
test("Drawing without replacement preserves the original pool", () => {
  const pool = [1, 2, 3, 4];
  assert.equal(new Set(draw(pool, 3)).size, 3);
  assert.deepEqual(pool, [1, 2, 3, 4]);
  assert.throws(() => draw(pool, 5));
});

test("The daily challenge changes at midnight UTC and wraps around", () => {
  assert.equal(dailyIndex(3, new Date("1970-01-03T23:59:59Z")), 2);
  assert.equal(dailyIndex(3, new Date("1970-01-04T00:00:00Z")), 0);
  assert.equal(dailyIndex(3, new Date("1970-01-04T01:00:00+01:00")), 0);
  assert.throws(() => dailyIndex(0));
});
test("The circle includes its boundary and crosses the date line", () => {
  const a = { lat: 0, lng: 179 };
  const b = { lat: 0, lng: -179 };
  assert.ok(withinRadius(a, b, distance(a, b)));
  assert.ok(!withinRadius(a, b, 220));
});
test("Year differences and sorting preserve the original order", () => {
  const dates = [{ year: 1920 }, { year: 1880 }];
  assert.deepEqual(chronological(dates), [dates[1], dates[0]]);
  assert.equal(dates[0].year, 1920);
  assert.equal(yearDifference(1880, 1920), 40);
  assert.equal(yearDifference(1920, 1880), 40);
  assert.equal(yearDifference(1920, 1920), 0);
});

test("Cooperative confirmations apply to one proposal revision only", () => {
  const b = new Ballot();
  b.propose(1, { year: 1920 });
  b.confirm(2, b.revision);
  const old = b.revision;
  b.propose(2, { year: 1940 });
  b.confirm(1, old);
  assert.equal(b.votes.size, 0);
  b.select(1);
  b.confirm(1, b.revision);
  b.confirm(2, b.revision);
  assert.deepEqual([...b.votes.values()], [{ year: 1920 }, { year: 1920 }]);
  b.leave(1);
  assert.equal(b.votes.size, 0);
  assert.equal(b.selected, undefined);
});
test("Distance and year totals remain separate even for zero or missing values", () => {
  const pin = { lat: 0, lng: 0 };
  const a = scoreAnswer({ pin, year: 1900 }, pin, 1910);
  assert.deepEqual(a, { km: 0, years: 10 });
  assert.deepEqual(addScore(a, { km: 5, years: 1 }), { km: 5, years: 11 });
  assert.deepEqual(addScore({}, scoreAnswer({ year: 1910 }, pin, 1910)), { km: undefined, years: 0 });
  assert.deepEqual(addScore({}, scoreAnswer({ pin }, pin)), { km: 0, years: undefined });
  assert.ok(validAnswer({ pin }, true, false));
  assert.ok(validAnswer({ year: 1910 }, false, true));
  assert.ok(!validAnswer({ pin }, true, true));
  assert.ok(!validAnswer({ year: 3000 }, false, true));
  assert.ok(!validAnswer({ pin: { lat: 91, lng: 0 } }, true, false));
});
