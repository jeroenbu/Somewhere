import { focusPool } from "../../src/game/journeys.ts";
import { ahead, areaDetails, compass, jump, seededRandom } from "../../src/game/game.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { interiorPoint, outline } from "../../scripts/neighbourhood.mjs";
import { Bullseye, countryGuess, worldRoadPoint, sampleRoad, freshStart, selectAreas, cityKey, regionKey, halfScoreOf, separationOf, listBounds, insideArea, listPoint, selectDutch, listCandidates, curatedOrder, points, progress, nearbyCity, dailyRandom, pickWorld, searchPoint, historyLimit, Ballot, addScore, scoreAnswer, validAnswer, dailyIndex, distance, draw, withinRadius } from "../../src/game/game.ts";
import { boundedLoader, worldAreas, dutchAreas, pools } from "../../src/game/locations.ts";

for (const [region, pool] of Object.entries(pools)) {
  test(`${region} has unique and valid starting points for a full game`, () => {
    assert.equal(new Set(pool.map(({ lat, lng }) => [lat, lng].join())).size, pool.length);
    for (const { lat, lng, title, clue, country } of pool) {
      assert.ok(title && clue && country);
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

test("Points reward closer guesses without charging for hints", () => {
  assert.equal(points(0), 1000);
  assert.equal(points(250), 500);
  assert.equal(points(750), 250);
  assert.ok(points(20015) < points(750));
});

test("Points follow the size of the chosen map", () => {
  const netherlands = { south: 50.8, north: 53.4, west: 3.4, east: 6.9 };
  const half = halfScoreOf(netherlands);
  assert.ok(half > 15 && half < 20, String(half));
  assert.equal(points(half, 0, 0, half), 500);
  assert.equal(points(half * 3, 10, 20, half), 220);
  assert.equal(points(0, 0, 0, half), 1000);
  // In a village the first 25 metres are free. Beyond, the score declines without a jump.
  assert.deepEqual([.012, .025, .026, .1, 1.025].map(km => points(km, 0, 0, 1)), [1000, 1000, 999, 930, 500]);
  assert.equal(points(.012, 3, 10, 1), 987);
  assert.equal(points(.025), 1000);
  // The World scale applies without a frame, without places and from the size of a continent on.
  assert.equal(halfScoreOf(), 250);
  assert.equal(halfScoreOf(listBounds([])), 250);
  assert.equal(halfScoreOf({ south: 35, north: 70, west: -20, east: 50 }), 250);
  // One village still allows for a kilometre.
  assert.equal(halfScoreOf({ south: 52, north: 52.01, west: 5, east: 5.01 }), 1);
  // Alaska continues past the date line.
  assert.ok(halfScoreOf({ south: 52, north: 54, west: 178, east: -178 }) < 20);
  assert.equal(progress([{ km: half, hints: 0, halfScore: half }]).recent.score, 500);
});

test("Progress compares equal recent windows of up to five individual rounds", () => {
  assert.equal(progress([]), undefined);
  const a = { km: 0, hints: 1 };
  const b = { km: 250, hints: 0 };
  assert.equal(progress([a]).previous, undefined);
  assert.deepEqual(progress([a, b, b, b, a]), {
    size: 2, recent: { score: 750, hints: 0.5 }, previous: { score: 500, hints: 0 },
  });
  assert.equal(progress(Array(12).fill(b)).size, 5);
});

test("Regional games avoid recent starts across different movement modes", () => {
  const nl = [...new Map(worldAreas.filter(p => p.country === "FR" && p.kind === "city").map(p => [p.title, p])).values()].slice(0, 16);
  const recent = nl.slice(0, 10).map(p => p.title);
  const next = curatedOrder(nl, recent, () => 0);
  assert.ok(next.slice(0, 5).every(p => !recent.includes(p.title)));
  assert.ok(!next.includes(nl[0]));
  assert.equal(new Set(next).size, nl.length - 1);
  assert.equal(curatedOrder(nl, [], () => 0)[0], nl[0]);
});

test("Even a fully played short journey can start five distinct rounds", () => {
  const journey = pools["Tussen de bergen"];
  const order = curatedOrder(journey, journey.map(p => p.title), () => 0);
  assert.equal(new Set(order.slice(0, 5)).size, 5);
  assert.ok(!order.includes(journey[0]));
  assert.equal(order[0], journey.at(-1));
});

const national = dutchAreas(
  JSON.parse(readFileSync(new URL("../../data/netherlands.json", import.meta.url))),
  JSON.parse(gunzipSync(readFileSync(new URL("../../data/nl-boundaries.bin", import.meta.url)))),
);
test("The Dutch catalogue covers every province and municipality with unique interior points", () => {
  assert.equal(new Set(national.map(p => p.municipality)).size, 342);
  assert.equal(new Set(national.map(p => p.code)).size, national.length);
  assert.ok(national.length > 14000);
  for (const p of national) {
    assert.ok(insideArea(p, p), p.code);
    assert.ok(insideArea(p, listPoint(p, () => 0.9)), p.code);
  }
  for (const level of ["easy", "mixed", "hard"]) {
    const pool = selectDutch(national, new Set(), level);
    assert.equal(new Set(pool.map(p => p.province)).size, 12);
    if (level === "easy") assert.ok(pool.every(p => p.density >= 1500));
    if (level === "hard") assert.ok(pool.every(p => p.density >= 0 && p.density < 500));
    if (level === "mixed") assert.equal(pool.length, national.length);
    const recent = [];
    for (let i = 0; i < 5; i++) {
      const area = listCandidates(pool, recent.map(p => p.code), () => 0)[0];
      assert.ok(recent.every(p => p.province !== area.province && distance(p, area) >= 3));
      recent.unshift(area);
    }
  }
});

test("Dutch lists combine overlapping levels once and keep retries within the chosen areas", () => {
  const keys = new Set(["P:Utrecht", "M:Utrecht", "BU03440121"]);
  const union = selectDutch(national, keys, "mixed");
  assert.deepEqual(union, national.filter(p => p.province === "Utrecht"));
  const small = selectDutch(national, new Set(["BU03440121", "BU03440123"]), "easy");
  assert.equal(small.length, 2);
  assert.equal(selectDutch(small, new Set(), "hard").length, 0);
  const attempts = listCandidates(small, small.map(p => p.code), () => 0, [small[0]]);
  assert.equal(attempts[0], small[1]);
  assert.equal(attempts[1], small[0]);
  assert.equal(listCandidates(small, [], () => 0, small).length, 3);
});

test("Boundary sampling excludes holes and handles separate islands", () => {
  const box = (a,b) => [[a,a],[b,a],[b,b],[a,b],[a,a]];
  const polygons = [[box(0, 10), box(2, 8)], [box(11, 12)]];
  const area = { boundary: polygons.flat().map(outline) };
  const [lng, lat] = interiorPoint(polygons);
  assert.ok(insideArea(area, { lat, lng }));
  assert.deepEqual(listBounds([area]), { south: 0, north: 12, west: 0, east: 12 });
  const acrossDateLine = { boundary: [[170e5, 50e5, 179e5, 60e5], [-179e5, 50e5, -130e5, 70e5]] };
  assert.deepEqual(listBounds([acrossDateLine]), { south: 50, north: 70, west: 170, east: -130 });
  assert.ok(!insideArea(area, { lat: 4, lng: 4 }));
  assert.ok(insideArea(area, { lat: 11.5, lng: 11.5 }));
});

const shapes = name => JSON.parse(gunzipSync(readFileSync(new URL(name, import.meta.url))));
const catalogue = { roads: shapes("../../data/roads.bin"), neighbourhoods: national, worldAreas,
  localities: shapes("../../data/localities.bin"), regions: shapes("../../data/regions.bin") };
const selection = (...keys) => selectAreas(catalogue, new Set(keys), "mixed");

for (const country of new Set(catalogue.regions.map(r => r.country))) {
  Object.assign(catalogue.roads, shapes("../../data/roads/" + country + ".bin"));
}

test("Every BAG locality has an interior anchor and namesakes can be selected independently", () => {
  const { localities } = catalogue;
  const byCode = new Map(national.map(p => [p.code, p]));
  assert.ok(localities.length > 2400);
  for (const town of localities) {
    assert.ok(insideArea(town, town));
    for (const code of town.codes) assert.ok(insideArea(town, byCode.get(code)));
  }
  const small = localities.find(p => !p.codes.length);
  assert.equal(selection(small.id)[0].code, small.id);
  const namesakes = localities.filter(p => p.name === "Broekhuizen");
  assert.ok(new Set(namesakes.map(p => p.municipality)).size > 1);
  for (const town of namesakes) {
    const pool = selection(town.id);
    assert.ok(pool.length && pool.every(p => p.group === town.id && insideArea(town, listPoint(p))));
  }
});

test("Mixed lists rotate through the four requested areas and deduplicate overlapping regions", () => {
  const keys = ["P:Friesland", "NE:BEL-3480", "R:IT:Toscana", "R:FR:Bretagne"];
  const pool = selection(...keys);
  const played = [];
  for (let i = 0; i < keys.length; i++) {
    played.unshift(listCandidates(pool, played.map(p => p.code), () => 0, played)[0]);
  }
  assert.deepEqual(new Set(played.map(p => p.country)), new Set(["Nederland", "BE", "IT", "FR"]));
  assert.equal(selection("C:BE", keys[1]).length, selection("C:BE").length);
  assert.equal(selection("P:Noord-Brabant", "BAG:1000").length, selection("P:Noord-Brabant").length);
  assert.equal(selection("C:NL", "BAG:1000").length, national.length);
  assert.equal(selection("NE:missing").length, 0);
});

test("International anchors match their country and region, city zones stay local", () => {
  for (const region of catalogue.regions) {
    for (const id of region.ids) {
      assert.equal(worldAreas[id].country, region.country);
      assert.ok(insideArea(region, worldAreas[id]));
    }
  }
  const city = worldAreas.find(p => p.title === "Antwerp" && p.country === "BE" && p.kind === "city");
  const key = cityKey(city);
  const pool = selection(key);
  assert.equal(pool.length, 5);
  for (const area of pool) {
    const point = listPoint(area, () => 0.99);
    assert.ok(insideArea(area, point) && distance(city, point) <= 3);
    assert.ok(!insideArea(area, { ...city, lat: city.lat + 0.03 }));
  }
  assert.equal(selectAreas(catalogue, new Set([key]), "hard").length, 0);
  assert.equal(selection("NE:BEL-3480", key).length, selection("NE:BEL-3480").length);
});

test("The exclusion radius applies to every recent start, including across the date line", () => {
  const recent = [{ lat: 51, lng: 4 }, { lat: 0, lng: 179.999 }];
  assert.equal(freshStart({ lat: 51.00009, lng: 4 }, recent), false);
  assert.equal(freshStart({ lat: 51.00449, lng: 4 }, recent), false);
  assert.equal(freshStart({ lat: 51.00450, lng: 4 }, recent), true);
  assert.equal(freshStart({ lat: 0, lng: -179.999 }, recent), false);
  assert.equal(freshStart({ lat: 51.00100, lng: 4 }, recent, 100), true);
  assert.equal(freshStart({ lat: 51, lng: 4 }, []), true);
  // A village, a small region, the Netherlands and the World.
  assert.deepEqual([1, 2.5, 17.4, 250].map(separationOf), [100, 250, 500, 500]);
});

test("Walking costs one point per step, including in progress, without negative scores", () => {
  assert.equal(points(0, 3), 997);
  assert.equal(points(250, 1), 499);
  assert.equal(points(750, 251), 0);
  assert.equal(progress([{ km: 0, hints: 0, steps: 4 }]).recent.score, 996);
});

test("Regional road draws interpolate within the chosen subdivision and respect difficulty", () => {
  const keys = new Set(["R:IT:Toscana"]);
  const groups = selectAreas(catalogue, keys, "mixed").filter(p => p.roadGroup);
  const mixed = groups.flatMap(group => {
    const roads = catalogue.roads[group.roadGroup.id];
    return roads.map((_, i) => sampleRoad(group, roads, new Set(), () => (i + 0.5) / roads.length));
  });
  assert.ok(mixed.length > 500);
  for (const p of mixed) {
    for (const n of [0, 0.5, 0.99]) assert.ok(insideArea(p, listPoint(p, () => n)));
  }
  assert.notDeepEqual(listPoint(mixed[0], () => 0.3), listPoint(mixed[0], () => 0.7));
  assert.ok(selectAreas(catalogue, keys, "easy").every(p => !p.roadGroup));
  assert.ok(selectAreas(catalogue, keys, "hard").every(p =>
    !p.roadGroup || sampleRoad(p, catalogue.roads[p.roadGroup.id], new Set(), () => 0).road[4]));
  const first = mixed[0];
  assert.notEqual(sampleRoad(groups[0], catalogue.roads[groups[0].roadGroup.id], new Set([first.code]), () => 0).code, first.code);
});

test("Dutch roads stay within their neighbourhood and any selected BAG boundary", () => {
  const withRoads = national.filter(p => catalogue.roads[p.code]);
  assert.ok(withRoads.length > 100);
  for (const p of withRoads) {
    const localRoads = catalogue.roads[p.code];
    for (const [x, y] of localRoads) assert.ok(insideArea(p, { lng: x / 1e5, lat: y / 1e5 }));
    assert.ok(insideArea(p, listPoint({ ...p, localRoads }, () => 0.02)));
  }
  const town = catalogue.localities.find(t => withRoads.some(p => t.codes.includes(p.code)));
  for (const p of selection(town.id)) {
    assert.ok(insideArea(town, listPoint({ ...p, localRoads: catalogue.roads[p.code] }, () => 0.9)));
  }
});

test("All country packs match the index and new regions get the right continent and difficulty", () => {
  const countries = new Map(worldAreas.map(area => [area.country, area.continent]));
  const keys = new Set([...countries.keys()].map(c => "C:" + c));
  const groups = selectAreas(catalogue, keys, "mixed").filter(p => p.roadGroup);
  const covered = new Set(groups.map(p => p.country));
  const count = groups.reduce((n, p) => n + p.roadGroup.count, 0);
  assert.deepEqual(covered, new Set([...countries.keys()].filter(c => c !== "NL")));
  let total = 0;
  for (const region of catalogue.regions) {
    const roads = catalogue.roads[region.id] ?? [];
    assert.equal(region.continent, countries.get(region.country));
    assert.equal(region.segments, roads.length);
    assert.equal(region.rural, roads.filter(p => p[4]).length);
    total += roads.length;
    if (roads.length) {
      const [x, y] = roads[0];
      assert.ok(insideArea(region, { lng: x / 1e5, lat: y / 1e5 }));
    }
  }
  assert.equal(total, count);
  for (const level of ["easy", "mixed", "hard"]) {
    const keys = new Set(["NE:THA-5499"]);
    const pool = selectAreas(catalogue, keys, level);
    assert.ok(pool.length <= 1);
    const roads = catalogue.roads["NE:THA-5499"];
    // Bueng Kan only has remote roads, so every level draws from those.
    assert.ok(roads.length && roads.every(road => road[4]));
    assert.equal(pool.reduce((n, p) => n + p.roadGroup.count, 0), roads.length);
    assert.ok(pool.every(p => p.foreign.continent === "Asia" && p.country === "TH"));
  }
});

test("Every region and country can be played on every level and keeps to that level where it can", () => {
  // Boundaries are checked elsewhere. The index holds the same counts.
  const { regions } = shapes("../../data/area-index.bin");
  const byKey = Map.groupBy(regions, region => region.parent ? regionKey(region) : region.id);
  for (const [country, rows] of Map.groupBy(regions, region => region.country)) byKey.set("C:" + country, rows);
  const allowed = { easy: ["city"], hard: ["road"] };
  let fallbacks = 0;
  for (const [key, rows] of byKey) {
    const places = rows.flatMap(region => region.ids.map(id => worldAreas[id].kind));
    const rural = rows.some(region => region.rural), near = rows.some(region => region.segments > region.rural);
    for (const level of ["easy", "hard"]) {
      const pool = selectAreas({ neighbourhoods: [], localities: [], regions: rows, worldAreas }, new Set([key]), level);
      assert.ok(pool.length, key + " " + level);
      assert.ok(pool.every(area => !area.roadGroup || area.roadGroup.count > 0), key);
      const kinds = new Set(pool.map(area => area.roadGroup ? area.roadGroup.rural ? "road" : "edge" : area.foreign.kind));
      if (places.includes(allowed[level][0]) || level === "hard" && rural) assert.deepEqual([...kinds], allowed[level], key + " " + level);
      else {
        fallbacks++;
        const small = places.includes("town") || places.includes("edge") || near;
        assert.ok([...kinds].every(kind => small ? kind === "town" || kind === "edge" : kind === (level === "easy" ? "road" : "city")), key + " " + level);
      }
    }
  }
  assert.ok(fallbacks > 1000);
  const roads = [[0, 0, 0, 0, 1], [1, 0, 0, 0, 0], [2, 0, 0, 0, 1], [3, 0, 0, 0, 0]];
  const group = rural => ({ code: "roads:x", roadGroup: { id: "x", rural, count: rural === undefined ? 4 : 2 } });
  const drawn = rural => [0, 0.3, 0.6, 0.9].map(random => sampleRoad(group(rural), roads, new Set(), () => random).road[0]);
  assert.deepEqual(drawn(undefined), [0, 1, 2, 3]);
  assert.deepEqual(drawn(true), [0, 0, 2, 2]);
  assert.deepEqual(drawn(false), [1, 1, 3, 3]);
});

test("World road draws are repeatable for daily play and stay within the hint allowance", () => {
  const area = { lat: 0, lng: 0, kind: "road" };
  const pack = { A: [[2000, 0, 1700, 0, 1], [0, 0, 0, 0, 0], [8000, 0, 0, 0, 1]] };
  assert.deepEqual(worldRoadPoint(area, pack, () => 0.5), { lat: 0, lng: 0.02 });
  assert.ok(distance(area, worldRoadPoint(area, pack, () => 0.99)) <= 2.5);
  const day = new Date("2026-03-01");
  assert.deepEqual(worldRoadPoint(area, pack, dailyRandom(day)), worldRoadPoint(area, pack, dailyRandom(day)));
  assert.deepEqual(worldRoadPoint(area, {}, () => 0.2), searchPoint(area, () => 0.2));
});

test("A miss ends a country streak without adding a point or losing the record", () => {
  assert.deepEqual(countryGuess(3, 3, "NL", "NL"), { correct: true, length: 4, best: 4 });
  assert.deepEqual(countryGuess(3, 6, "BE", "NL"), { correct: false, length: 3, best: 6 });
  assert.equal(countryGuess(0, 6, "JP", "JP").best, 6);
});

test("Bullseye allows one valid probe per player, handles the date line and resets each round", () => {
  const game = new Bullseye();
  const center = { lat: 0, lng: -179 }, start = { lat: 0, lng: 179 };
  assert.equal(game.probe(1, center, -1, start), undefined);
  assert.equal(game.probe(1, { lat: NaN, lng: 0 }, 250, start), undefined);
  assert.equal(game.probe(1, center, 250, start).hit, true);
  assert.equal(game.probe(1, center, 750, start), undefined);
  assert.equal(game.probe(2, { lat: 0, lng: 0 }, 3000, start).hit, false);
  assert.equal(game.circles.size, 2);
  assert.equal(new Bullseye().circles.size, 0);
});

test("Five starts in three Loenen neighbourhoods respect both boundaries and separation", () => {
  const pool = selection("BAG:2251");
  const random = dailyRandom(new Date("2026-03-01"));
  assert.equal(pool.length, 3);
  const played = [], starts = [];
  for (let i = 0; i < 5; i++) {
    const area = listCandidates(pool, played.map(p => p.code), random, played)[0];
    const point = listPoint(area, random, starts);
    assert.ok(insideArea(area, point) && freshStart(point, starts));
    starts.push(point);
    played.unshift(area);
  }
  assert.equal(new Set(played).size, 3);
});

test("The search index matches the full catalogue for towns, regions and clipped city zones", () => {
  const index = shapes("../../data/area-index.bin");
  const metadata = { ...catalogue, ...index };
  assert.deepEqual(index.localities, catalogue.localities.map(({ boundary, ...town }) => town));
  assert.deepEqual(index.regions.map(({ anchors, ...r }) => r),
    catalogue.regions.filter(r => r.ids.length || r.segments).map(({ boundary, ...r }) => r));
  const keys = new Set(worldAreas.filter(p => ["city", "town"].includes(p.kind)).map(cityKey));
  const codes = data => selectAreas(data, keys, "mixed").map(p => p.code);
  assert.deepEqual(codes(metadata), codes(catalogue));
});

test("The pack cache coalesces requests, evicts the least recently used pack and retries failures", async () => {
  let calls = 0;
  const load = boundedLoader(2, async key => {
    calls++;
    if (key === "error") throw Error("offline");
    return key;
  });
  const first = load("FR");
  assert.equal(first, load("FR"));
  await load("IT");
  await load("FR");
  await load("BE");
  assert.equal(load("FR"), first);
  await load("IT");
  assert.equal(calls, 4);
  await assert.rejects(load("error"));
  await assert.rejects(load("error"));
  assert.equal(calls, 6);
});

test("Targeted practice respects difficulty and falls back when a country has no eligible starts", () => {
  const pool = [{ country: "NL", kind: "city" }, { country: "BE", kind: "road" }];
  assert.equal(focusPool(pool, ["NL"], "hard"), pool);
  assert.deepEqual(focusPool(pool, ["NL"], "easy"), [pool[0]]);
  assert.equal(focusPool(pool, [], "mixed"), pool);
});

test("A shared anchor draws the same sequence on retry", () => {
  const sequence = seed => Array.from({ length: 5 }, seededRandom(seed));
  assert.deepEqual(sequence(0), sequence(0));
  assert.notDeepEqual(sequence(0), sequence(1));
});

test("A jump uses the current bearing and costs less than repeated walking", () => {
  const origin = { lat: 52, lng: 4 };
  const { metres, cost } = jump;
  assert.deepEqual(jump, { metres: 500, cost: 10 });
  for (const heading of [0, 90, 180, 270, 345]) {
    const target = ahead(origin, heading, metres);
    assert.ok(Math.abs(distance(origin, target) * 1000 - metres) < 0.001);
  }
  // Street View panoramas lie roughly ten metres apart, so walking 500 m costs far more steps.
  assert.ok(cost > 1 && cost < metres / 10);
  assert.equal(points(0, 3, cost), 987);
  assert.ok(ahead(origin, 180, 500).lat < origin.lat);
  assert.ok(ahead({ lat: 0, lng: 179.999 }, 90, 1000).lng < -179);
  assert.equal(progress([{ km: 0, hints: 1, steps: 3, jumpCost: 6 }]).recent.score, 991);
  assert.equal(points(0, 999, 6), 0);
});

test("Compass points follow the bearing between two places", () => {
  const centre = { lat: 52, lng: 4 };
  assert.equal(compass(centre, { lat: 52.2, lng: 4 }), "noorden");
  assert.equal(compass(centre, { lat: 52.1, lng: 4.16 }), "noordoosten");
  assert.equal(compass(centre, { lat: 52, lng: 4.3 }), "oosten");
  assert.equal(compass(centre, { lat: 51.8, lng: 4 }), "zuiden");
  assert.equal(compass(centre, { lat: 51.9, lng: 3.84 }), "zuidwesten");
  assert.equal(compass(centre, { lat: 52, lng: 3.7 }), "westen");
  assert.equal(compass(centre, { lat: 52.2, lng: 3.95 }), "noorden", "Slightly west of north still reads north");
  assert.equal(compass({ lat: 0, lng: 179.9 }, { lat: 0, lng: -179.9 }), "oosten", "Across the date line");
});

test("World areas that share a name get a unique description", () => {
  const amsterdam = worldAreas.filter(area => area.country === "NL" && area.title === "Amsterdam");
  const details = areaDetails(worldAreas);
  assert.deepEqual(amsterdam.map(area => details.get(area)), [
    { kind: "city" },
    { kind: "road", direction: "zuiden", km: 12 },
    { kind: "road", direction: "noorden", km: 19 },
    { kind: "road", direction: "noorden", km: 33 },
  ]);
  const unique = worldAreas.filter(area => !worldAreas.some(other => other !== area
    && other.country === area.country && other.title === area.title));
  assert.ok(unique.every(area => !details.has(area)), "A unique name needs no description");
  const labels = worldAreas.map(area => {
    const detail = details.get(area);
    return [area.country, area.title, detail?.kind, detail?.direction, detail?.km, detail?.variant].join("|");
  });
  assert.equal(new Set(labels).size, worldAreas.length, "Every World area reads differently");
});
