import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { test } from "node:test";
import assert from "node:assert/strict";
import { FormatRound, attempts, budgetFor, heat, regionLabel, totals, zoomQuestions } from "../../src/formats/rules.ts";
import { points } from "../../src/game/game.ts";
import { pools, worldAreas } from "../../src/game/locations.ts";

const pin = lng => ({ lat: 0, lng });
const countries = new Map(worldAreas.map(area => [area.country, area.continent]));

test("temperature compares consecutive guesses against the original start", () => {
  const start = pin(0);
  const round = new FormatRound("temperature", start);
  start.lng = 90;
  assert.equal(round.submit(pin(12)), false);
  assert.equal(round.feedback, "first");
  assert.equal(round.submit(pin(8)), false);
  assert.equal(round.feedback, "warmer");
  assert.equal(round.submit(pin(-8)), false);
  assert.equal(round.feedback, "equal");
  assert.equal(round.submit(pin(9)), true);
  assert.equal(round.feedback, "colder");
  assert.equal(round.submit(pin(1)), false);
  assert.equal(round.guesses.length, attempts);
});

test("warmth follows the distance and the size of the map", () => {
  const km = [0, 100, 250, 700, 2000, 9000];
  const words = ["blazing", "hot", "warm", "lukewarm", "cold", "freezing"];
  assert.deepEqual(km.map(km => heat(km, 250)), words);
  assert.deepEqual(km.map(km => heat(km / 50, 5)), words);
});

test("classic, invalid and perfect guesses", () => {
  const round = new FormatRound("classic", pin(0));
  assert.equal(round.submit(pin(181)), false);
  assert.equal(round.submit(pin(70)), true);
  assert.equal(new FormatRound("temperature", pin(0)).submit(pin(0)), true);
});

test("zoom covers catalogue codes and curated country names", () => {
  for (const place of Object.values(pools).flat()) {
    const questions = zoomQuestions(place, countries);
    assert.equal(questions.length, place.province ? 3 : 2, place.country);
  }
  const questions = zoomQuestions({ country: "Nederland", province: "Fryslân" }, countries);
  const round = new FormatRound("zoom", pin(0), questions);
  assert.equal(round.submit(pin(0)), false);
  assert.equal(round.choose(" "), false);
  assert.equal(round.choose("Europe"), true);
  assert.equal(round.choose("BE"), true);
  assert.equal(round.choose("  frySLAN "), true);
  assert.equal(round.correct, 2);
  assert.equal(round.submit(pin(1)), true);
});

test("zoom skips the stages that the chosen map gives away", () => {
  const place = { country: "FR", province: "Finistère" };
  const asked = known => zoomQuestions(place, countries, known).map(question => question.level);
  assert.deepEqual(asked("world"), ["continent", "country", "region"]);
  assert.deepEqual(asked("continent"), ["country", "region"]);
  assert.deepEqual(asked("country"), ["region"]);
  assert.deepEqual(asked("region"), []);
  const round = new FormatRound("zoom", pin(0), zoomQuestions(place, countries, "region"));
  assert.equal(round.submit(pin(1)), true);
});

test("zoom names the level it wants where a wider region exists", () => {
  const { regions } = JSON.parse(gunzipSync(readFileSync("data/area-index.bin")));
  for (const country of new Set(regions.filter(region => region.parent).map(region => region.country)))
    assert.notEqual(regionLabel(country), "region", country);
  assert.deepEqual(["FR", "IT", "NL", "DE", undefined].map(regionLabel), ["department", "province", "province", "region", "region"]);
});

test("zoom accepts a region under every name the interface shows", () => {
  const place = { country: "HR", province: "Požeško-Slavonska",
    regionNames: ["Požeško-Slavonska", "Požega-Slavonië", "Požega-Slavonia (county)", "Gespanschaft Požega-Slawonien", "Požega-Slavonie"] };
  const right = (place, choice) => {
    const round = new FormatRound("zoom", pin(0), zoomQuestions(place, countries, "country"));
    round.choose(choice);
    return round.correct === 1;
  };
  for (const name of [...place.regionNames, "pozega slavonie", " POŽEGA-SLAVONIA "]) assert.ok(right(place, name), name);
  for (const name of ["Slavonia", "Brodsko-Posavska", "()", "county"]) assert.ok(!right(place, name), name);
  const dutch = { country: "NL", province: "Noord-Holland" };
  for (const name of ["Noord-Holland", "noord holland", "North Holland", "Hollande-Septentrionale"]) assert.ok(right(dutch, name), name);
  assert.ok(!right(dutch, "Zuid-Holland"));
});

test("distance budget uses unrounded final distances and score includes steps", () => {
  const rows = [{ km: 55.25, steps: 2, hints: 1 }, { km: 45, steps: 1, hints: 3 }];
  assert.deepEqual(totals(rows, 100), {
    km: 100.25, remaining: -0.25, hints: 4, score: points(55.25, 2) + points(45, 1),
  });
});

test("budgets keep the same share of every map and read easily", () => {
  const world = [100, 500, 1000, 5000, 20000];
  assert.deepEqual(world.map(km => budgetFor(km, 250)), world);
  assert.deepEqual(world.map(km => budgetFor(km, 17.5)), [7, 35, 70, 350, 1500]);
  assert.deepEqual(world.map(km => budgetFor(km, 1)), [1, 2, 4, 20, 80]);
  const half = 17.5;
  assert.equal(totals([{ km: 17.5, steps: 0, hints: 0, halfScore: half }, { km: 0, steps: 5, hints: 0, halfScore: half }], 35).score, 500 + 995);
});

test("missing a round fails the budget without awarding points or counting a distance", () => {
  const rows = [{ km: 55, steps: 2, hints: 1 }, { km: 0, missed: true, steps: 0, hints: 3 }];
  assert.deepEqual(totals(rows, 500), { km: 55, remaining: null, hints: 4, score: points(55, 2) });
});
