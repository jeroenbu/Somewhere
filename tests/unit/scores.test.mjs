import test from "node:test";
import assert from "node:assert/strict";
import { budgetLeft, groupGames, missed, roundPoints, sortGames, streetViewLink, validGame } from "../../src/scores/games.ts";
import { nearestPlace, points } from "../../src/game/game.ts";
import { inEveryLanguage } from "../../src/i18n/i18n.ts";
import { verdict } from "../../src/score.ts";

const at = minute => `2026-01-01T10:${String(minute).padStart(2, "0")}:00.000Z`;
const solo = { id: "a", kind: "solo", rounds: 3 };
const round = (game, index, minute, extra) => ({ played: at(minute), individual: true, game: { ...game, round: index }, ...extra });

test("rounds of one game form one score, in playing order", () => {
  const [game, ...others] = groupGames([round(solo, 3, 9, { km: 250 }), round(solo, 1, 1, { km: 0 }), round(solo, 2, 5, { km: 0, steps: 10, jumpCost: 20 })]);
  assert.equal(others.length, 0);
  assert.deepEqual(game.rounds.map(row => row.game.round), [1, 2, 3]);
  assert.equal(game.score, 1000 + points(0, 10, 20) + 500);
  assert.equal(game.max, 3000);
  assert.equal(game.played, at(1));
  assert.ok(game.finished);
});

test("missed and unplayed rounds count as zero", () => {
  const rows = [round(solo, 1, 1, { km: 0 }), round(solo, 2, 2)];
  assert.ok(missed(rows[1]));
  assert.equal(roundPoints(rows[1]), 0);
  const [game] = groupGames(rows);
  assert.deepEqual([game.score, game.max, game.finished], [1000, 3000, false]);
});

test("a streak counts countries and ends with a miss", () => {
  const streak = { id: "s", kind: "streak" };
  const rows = [round(streak, 1, 1, { correct: true }), round(streak, 2, 2, { correct: true })];
  assert.deepEqual(groupGames(rows).map(({ score, max, finished }) => [score, max, finished]), [[2, undefined, false]]);
  const [game] = groupGames([...rows, round(streak, 3, 3, { correct: false })]);
  assert.deepEqual([game.score, game.finished, missed(game.rounds[2])], [2, true, false]);
});

test("earlier Street View rounds stand alone and practice rounds stay out", () => {
  const games = groupGames([{ played: at(1), individual: true, km: 10 }, { played: at(2), individual: true, km: 20 },
    // A cooperative group round, told apart from group and solo practice by its place.
    { played: at(3), individual: false, km: 30, world: { place: "Test", country: "NL" } },
    { played: at(4), individual: false, km: 1 }, { played: at(5), km: 1 }]);
  assert.deepEqual(games.map(game => [game.kind, game.played, game.max, game.finished]),
    [1, 2, 3].map(minute => ["earlier", at(minute), 1000, true]));
  assert.equal(new Set(games.map(game => game.id)).size, 3);
});

test("a group game with a skipped round is unfinished", () => {
  const group = { id: "g", kind: "group", rounds: 5 };
  const [game] = groupGames([round(group, 5, 5, { km: 0 })]);
  assert.deepEqual([game.score, game.max, game.finished], [1000, 5000, false]);
});

test("games sort by date or by share of the maximum score", () => {
  const games = groupGames([
    round(solo, 1, 1, { km: 0 }), round(solo, 2, 2, { km: 0 }), round(solo, 3, 3, { km: 250 }),
    round({ id: "b", kind: "daily", rounds: 1 }, 1, 5, { km: 0 }),
    round({ id: "c", kind: "streak" }, 1, 9, { correct: true }),
  ]);
  assert.deepEqual(sortGames(games, "newest").map(game => game.kind), ["streak", "daily", "solo"]);
  assert.deepEqual(sortGames(games, "best").map(game => game.kind), ["daily", "solo", "streak"]);
});

test("a round scores on the scale of its map, and older games keep the World scale", () => {
  const game = { id: "d", kind: "solo", rounds: 1 };
  assert.equal(groupGames([round(game, 1, 1, { km: 17.5 })])[0].score, points(17.5));
  const [scaled] = groupGames([round({ ...game, halfScore: 17.5 }, 1, 1, { km: 17.5 })]);
  assert.deepEqual([scaled.score, scaled.max], [500, 1000]);
  const info = { ...game, round: 1 };
  assert.ok(validGame({ ...info, halfScore: 17.5 }));
  for (const halfScore of [0, -1, NaN, Infinity, "17.5", null]) assert.ok(!validGame({ ...info, halfScore }), String(halfScore));
});

test("the distance budget is only judged for a finished game", () => {
  const game = { id: "d", kind: "solo", rounds: 2, budget: 100 };
  const first = round(game, 1, 1, { km: 30 });
  assert.equal(budgetLeft(groupGames([first])[0]), undefined);
  assert.equal(budgetLeft(groupGames([first, round(game, 2, 2, { km: 50 })])[0]), 20);
  assert.equal(budgetLeft(groupGames([first, round(game, 2, 2)])[0]), null);
});

test("a game record needs known values", () => {
  assert.ok(validGame({ ...solo, round: 1, level: undefined, style: undefined }));
  for (const wrong of [undefined, null, [], {}, { ...solo, round: 0 }, { ...solo, round: 1, level: "extreme" }, { ...solo, round: 1, constructor: 1 }])
    assert.ok(!validGame(wrong), JSON.stringify(wrong));
});

test("a Street View link names the panorama and falls back to its coordinates", () => {
  const link = new URL(streetViewLink({ lat: 52.5, lng: -4.25 }, "a&b=c"));
  assert.equal(link.origin + link.pathname, "https://www.google.com/maps/@");
  assert.deepEqual(Object.fromEntries(link.searchParams),
    { api: "1", map_action: "pano", viewpoint: "52.5,-4.25", heading: "0", pitch: "0", pano: "a&b=c" });
  assert.ok(!streetViewLink({ lat: 1, lng: 2 }).includes("pano="));
});

test("the nearest catalogued place skips roads and gives the direction from that place", () => {
  const pool = [{ kind: "road", lat: 52, lng: 5 }, { kind: "city", title: "South", lat: 51, lng: 5 }, { kind: "town", title: "Far", lat: 60, lng: 5 }];
  const near = nearestPlace({ lat: 52, lng: 5 }, pool);
  assert.equal(near.area.title, "South");
  assert.equal(near.direction, "noorden");
  assert.ok(Math.abs(near.km - 111) < 1);
});

test("the cheer after a round depends on the points alone", () => {
  const cheers = ["Voltreffer!", "Heel dichtbij!", "Goed gezien!", "Op de goede weg", "Ver van huis"];
  assert.deepEqual([980, 850, 400, 150, 149].map(verdict), cheers);
  assert.deepEqual([1000, 979, 849, 399, 0].map(verdict), cheers);
  // The texts pass through a variable, so check their translations here.
  for (const cheer of cheers) assert.equal(inEveryLanguage(cheer).length, 4);
});
