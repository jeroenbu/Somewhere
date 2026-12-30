import { test } from "node:test";
import assert from "node:assert/strict";
import {
  confusions, countryStats, groupPlaces, involving, missedLastTime, otherSide, placeKey, practiceOrder, weakest,
} from "../../src/learning/analysis.ts";
import { points } from "../../src/game/game.ts";

let counter = 0;
const day = 86_400_000;
function round(country, km, extra = {}) {
  counter++;
  return {
    id: "r" + counter, played: Date.UTC(2026, 0, 1) + counter * day, title: "Place " + counter, country,
    km, hints: 0, steps: 0, note: "", favorite: false, wishlist: false, guess: { lat: 0, lng: 0 }, ...extra,
  };
}

test("Country statistics average points, distance and the share of pins in the right country", () => {
  const [stats] = countryStats([
    round("DE", 0, { guessed: "DE" }), round("DE", 250, { guessed: "AT" }), round("DE", 500, { guessed: "DE" }),
    round("DE", 100, { guess: undefined }),
  ]);
  assert.equal(stats.country, "DE");
  assert.equal(stats.rounds, 4);
  assert.equal(stats.avgKm, 212.5);
  assert.equal(stats.avgPoints, (points(0) + points(250) + points(500) + points(100)) / 4);
  assert.equal(stats.hitRate, 2 / 3, "rounds without a pin cannot be right or wrong");
  assert.equal(stats.enough, true);
});

test("Country scores include the points lost to steps, like the score shown after a round", () => {
  const [stats] = countryStats([round("PT", 0, { steps: 30 }), round("PT", 250, { steps: 10 }), round("PT", 250)]);
  assert.equal(stats.avgPoints, (points(0, 30) + points(250, 10) + points(250)) / 3);
  assert.equal(stats.avgPoints, (970 + 490 + 500) / 3);
  assert.equal(stats.weakness, (970 + 490 + 500 + 500) / 4);
  assert.equal(points(5, 2000), 0, "a score never drops below zero");
  assert.equal(countryStats([round("PT", 5, { steps: 2000 })])[0].avgPoints, 0);
});

test("Rounds without a country or a distance are ignored", () => {
  assert.deepEqual(countryStats([round(undefined, 10), round("FR", undefined), round("FR", -1)]), []);
  assert.deepEqual(weakest([]), []);
});

test("A country with few rounds is marked and a single bad round does not outrank a long weak record", () => {
  const rounds = [round("JP", 9000), ...Array.from({ length: 6 }, () => round("IT", 2000))];
  const order = weakest(rounds);
  assert.equal(order.find(row => row.country === "JP").enough, false);
  assert.equal(order.find(row => row.country === "IT").enough, true);
  // Six rounds averaging 111 points rank below one round of 27 points that is pulled towards neutral.
  assert.deepEqual(order.map(row => row.country), ["IT", "JP"]);
  const mixed = weakest([round("PT", 20), round("ES", 3000)]);
  assert.deepEqual(mixed.map(row => row.country), ["ES", "PT"]);
});

test("Ranking ties go to the country played longest ago", () => {
  const a = round("AA", 100), b = round("BB", 100);
  assert.deepEqual(weakest([b, a]).map(row => row.country), ["AA", "BB"]);
});

test("Confusions need repeated, clearly missed rounds and merge both directions", () => {
  const rounds = [
    round("DE", 400, { guessed: "AT" }),
    round("AT", 350, { guessed: "DE" }),
    round("DE", 600, { guessed: "AT" }),
    round("DE", 30, { guessed: "AT" }),
    round("NL", 500, { guessed: "BE" }),
    round("FR", 500, { guessed: undefined }),
    round("DE", 700, { guessed: "DE" }),
  ];
  const pairs = confusions(rounds);
  assert.equal(pairs.length, 1, "a single occurrence and a 30 km border miss are not confusion");
  assert.deepEqual({ a: pairs[0].a, b: pairs[0].b, aAsB: pairs[0].aAsB, bAsA: pairs[0].bAsA, total: pairs[0].total },
    { a: "AT", b: "DE", aAsB: 1, bAsA: 2, total: 3 });
  assert.equal(confusions(rounds, 1).length, 2);
  assert.deepEqual(involving(pairs, "DE"), pairs);
  assert.deepEqual(involving(pairs, "NL"), []);
  assert.equal(otherSide(pairs[0], "DE"), "AT");
  assert.equal(otherSide(pairs[0], "AT"), "DE");
});

test("Places group by the saved place, newest first, with visit trend and observations", () => {
  const one = round("DE", 800, { title: "Omgeving van Berlin", place: "Berlin", note: "Brede lanen" });
  const two = round("DE", 90, { title: "Omgeving van Berlin", place: "Berlin", note: "Brede lanen", wishlist: true });
  const other = round("DE", 40, { title: "Omgeving van Berlin", place: "Bonn" });
  const texel = round("NL", 10, { title: "Texel" });
  const places = groupPlaces([one, two, other, texel]);
  assert.equal(places.length, 3);
  const berlin = places.find(place => place.key === "W:DE:Berlin");
  assert.deepEqual(berlin.rounds.map(row => row.id), [two.id, one.id]);
  assert.equal(berlin.bestKm, 90);
  assert.equal(berlin.latestKm, 90);
  assert.equal(berlin.improvement, 710);
  assert.deepEqual(berlin.observations, ["Brede lanen"]);
  assert.equal(berlin.wishlist, true);
  assert(places.some(place => place.key === "T:Texel"));
  assert.equal(placeKey({ title: "Texel" }), "T:Texel");
  assert.equal(placeKey({ title: "x", place: "Bonn", country: "DE" }), "W:DE:Bonn");
  assert.equal(places[0].last >= places.at(-1).last, true);
});

test("A place counts as missed when the latest visit scored under 400 points", () => {
  const far = groupPlaces([round("US", 2000, { place: "A" })])[0];
  const near = groupPlaces([round("US", 2000, { place: "B" }), round("US", 5, { place: "B", played: Date.UTC(2027, 0, 1) })])[0];
  assert.equal(missedLastTime(far), true);
  assert.equal(missedLastTime(near), false);
  assert.equal(groupPlaces([{ ...round("US", 1), km: undefined, place: "C" }])[0].bestKm, undefined);
});

test("A place is missed when steps push the latest score under 400 points, and the visit keeps its score", () => {
  assert.equal(points(360), 410);
  const walked = groupPlaces([round("US", 360, { place: "A", steps: 20 })])[0];
  const still = groupPlaces([round("US", 360, { place: "B", steps: 0 })])[0];
  assert.equal(walked.latestPoints, 390);
  assert.equal(still.latestPoints, 410);
  assert.equal(missedLastTime(walked), true);
  assert.equal(missedLastTime(still), false);
  assert.equal(groupPlaces([{ ...round("US", 1), km: undefined, place: "C" }])[0].latestPoints, undefined);
  // A visit keeps the score of its map, while countries are compared on the World scale.
  const small = round("NL", 17.5, { place: "D", steps: 0, halfScore: 17.5 });
  assert.equal(groupPlaces([small])[0].latestPoints, 500);
  assert.equal(countryStats([small])[0].avgPoints, points(17.5));
});

test("Practice order lists weakest countries first and only countries the game can draw", () => {
  const rounds = [round("FR", 20), round("DE", 4000), round("XX", 9000), round("ES", 1500)];
  assert.deepEqual(practiceOrder(rounds, ["FR", "DE", "ES"]), ["DE", "ES", "FR"]);
  assert.deepEqual(practiceOrder([], ["FR"]), []);
});

test("Analysis stays fast with tens of thousands of rounds in one country and at one place", () => {
  const many = Array.from({ length: 50_000 }, (_, i) => ({
    id: "m" + i, played: i, title: "Omgeving van Berlin", place: "Berlin", country: "DE", km: i % 700, hints: 0, steps: 0, note: i % 100 ? "" : "Notitie " + i,
    favorite: false, wishlist: false, guess: { lat: 1, lng: 1 }, guessed: i % 5 ? "DE" : "AT",
  }));
  const started = performance.now();
  const [stats] = countryStats(many);
  const places = groupPlaces(many);
  const pairs = confusions(many);
  const order = weakest(many);
  const elapsed = performance.now() - started;
  assert.equal(stats.rounds, 50_000);
  assert.equal(places.length, 1);
  assert.equal(places[0].rounds.length, 50_000);
  assert.equal(places[0].rounds[0].id, "m49999", "newest first");
  assert.equal(pairs[0].total, many.filter(row => row.guessed === "AT" && row.km >= 150).length);
  assert.equal(order.length, 1);
  // Copying the list on every round would take many seconds here.
  assert(elapsed < 1500, "took " + Math.round(elapsed) + " ms");
});
