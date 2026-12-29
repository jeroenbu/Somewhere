import { test } from "node:test";
import assert from "node:assert/strict";
import { nearbyCity, dailyRandom, pickWorld, searchPoint, historyLimit, Ballot, addScore, scoreAnswer, validAnswer, dailyIndex, distance, draw, withinRadius } from "./game.ts";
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
test("Cooperative confirmations apply to one proposal revision only", () => {
  const b = new Ballot();
  b.propose(1, { pin: { lat: 1, lng: 2 } });
  b.confirm(2, b.revision);
  const old = b.revision;
  b.propose(2, { pin: { lat: 3, lng: 4 } });
  b.confirm(1, old);
  assert.equal(b.votes.size, 0);
  b.select(1);
  b.confirm(1, b.revision);
  b.confirm(2, b.revision);
  assert.deepEqual([...b.votes.values()], [{ pin: { lat: 1, lng: 2 } }, { pin: { lat: 1, lng: 2 } }]);
  b.leave(1);
  assert.equal(b.votes.size, 0);
  assert.equal(b.selected, undefined);
});
test("Only valid locations count and zero distances stay in the total", () => {
  const pin = { lat: 0, lng: 0 };
  const a = scoreAnswer({ pin }, pin);
  assert.deepEqual(a, { km: 0 });
  assert.deepEqual(addScore(a, { km: 5 }), { km: 5 });
  assert.ok(validAnswer({ pin }));
  assert.ok(!validAnswer({}));
  assert.ok(!validAnswer({ pin: { lat: 91, lng: 0 } }));
});

test("World balances consecutive starts, including separate one-round games", () => {
  let seed = 8;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const history = [];
  const counts = new Map();
  for (let i = 0; i < historyLimit + 10; i++) {
    const next = pickWorld(pools.Wereld, history, "mixed", [], random);
    assert.ok(!history.slice(-historyLimit).includes(next));
    assert.ok(history.slice(-25).every(p => distance(p, next) >= 20));
    assert.ok(history.slice(-4).every(p => p.continent !== next.continent));
    assert.ok(history.slice(-3).every(p => p.kind !== next.kind));
    counts.set(next.continent, (counts.get(next.continent) ?? 0) + 1);
    history.push(next);
  }
  assert.equal(counts.size, 6);
  assert.ok([...counts.values()].every(n => n >= 25 && n <= 43));
  assert.ok(new Set(history.map(p => p.country)).size > 35);
});

test("World retries respect difficulty and skip previous attempts", () => {
  for (const [level, kind] of [["easy", "city"], ["hard", "road"]]) {
    const tried = [];
    for (let i = 0; i < 3; i++) {
      const area = pickWorld(pools.Wereld, [], level, tried, () => 0);
      assert.equal(area.kind, kind);
      assert.ok(!tried.includes(area));
      tried.push(area);
      const point = searchPoint(area, () => 0.5);
      assert.ok(distance(area, point) > 0 && distance(area, point) < 1.51);
    }
  }
});

test("A sparsely mapped country gets the same chance as a dense one", () => {
  const cities = pools.Wereld.filter(p => p.country === "US" && p.kind === "city");
  const canada = pools.Wereld.find(p => p.country === "CA" && p.kind === "city");
  const pool = [...cities, canada];
  assert.equal(pickWorld(pool, [], "easy", [], () => 0.75), canada);
  assert.equal(pickWorld(pool, [], "easy", [], () => 0.25).country, "US");
  assert.equal(pickWorld([canada], [canada], "easy"), canada);
});

test("The daily location and retries are repeatable until midnight UTC", () => {
  function searches(date) {
    const random = dailyRandom(new Date(date));
    const tried = [];
    return Array.from({ length: 3 }, () => {
      const area = pickWorld(pools.Wereld, [], "mixed", tried, random);
      tried.push(area);
      return searchPoint(area, random);
    });
  }
  const today = searches("2026-03-20T00:00:00Z");
  assert.deepEqual(searches("2026-03-20T23:59:59Z"), today);
  assert.notDeepEqual(searches("2026-03-21T00:00:00Z")[0], today[0]);
  assert.equal(new Set(today.map(p => p.lat)).size, 3);
});

test("An optional area hint uses a different city in the same country", () => {
  const area = { title: "A", country: "NL", lat: 0, lng: 0, kind: "city" };
  const cities = [area, { ...area, title: "B", country: "BE", lat: 0.3 },
    { ...area, title: "C", lat: 0.1 }, { ...area, title: "D", lat: 3 },
    { ...area, title: "E", kind: "town", lat: 0.5 }];
  assert.equal(nearbyCity(area, cities), undefined);
  cities.push({ ...area, title: "F", lat: 1.5 }, { ...area, title: "G", lat: 0.88 });
  assert.deepEqual(nearbyCity(area, cities), { city: "G", radius: 150 });
});
