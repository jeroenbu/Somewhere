import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { countryAt, countryShapes, isoByNumeric, silhouette } from "../../src/learning/countries.ts";
import { compare, facts, hasClues } from "../../src/learning/clues.ts";
import {
  clearJournal, clearQuiz, journalKey, journalLimit, loadRounds, playableCountries, quizKey, readJournal, readQuiz,
  recordQuiz, saveJournalNote,
} from "../../src/learning/history.ts";
import { makeQuestion, quizPool, quizWeights } from "../../src/learning/quiz.ts";
import { worldAreas } from "../../src/game/locations.ts";
import { atlasPrefix } from "../../src/settings/keys.ts";

const require = createRequire(import.meta.url);
const topology = require("world-atlas/countries-110m.json");

function memory(initial = {}) {
  const rows = new Map(Object.entries(initial));
  return {
    get length() { return rows.size; },
    key: index => [...rows.keys()][index] ?? null,
    getItem: key => rows.get(key) ?? null,
    setItem: (key, value) => { rows.set(key, String(value)); },
    removeItem: key => { rows.delete(key); },
  };
}
const full = { ...memory(), getItem: () => null, setItem: () => { throw Error("Quota"); }, removeItem: () => { throw Error("Blocked"); } };

test("Every polygon on the map resolves to a valid, unique ISO code, apart from three disputed or unnumbered ones", () => {
  const unresolved = [];
  const seen = new Set();
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  for (const geometry of topology.objects.countries.geometries) {
    const code = isoByNumeric[String(geometry.id ?? "").padStart(3, "0")];
    if (!code) { unresolved.push(geometry.properties.name); continue; }
    assert.match(code, /^[A-Z]{2}$/);
    assert(!seen.has(code), "duplicate " + code);
    seen.add(code);
    assert.notEqual(names.of(code), code, code + " is not a region");
  }
  assert.deepEqual(unresolved.sort(), ["Kosovo", "N. Cyprus", "Somaliland"]);
  assert.equal(countryShapes().length, seen.size);
});

test("Catalogue places resolve to their own country, apart from border towns on the coarse map", () => {
  let wrong = 0;
  for (const area of worldAreas) if (countryAt(area) !== area.country) wrong++;
  assert(wrong / worldAreas.length < 0.01, wrong + " of " + worldAreas.length + " places resolve elsewhere");
});

test("Countries are found by coordinates, including small states and open sea", () => {
  assert.equal(countryAt({ lat: 52.52, lng: 13.405 }), "DE");
  assert.equal(countryAt({ lat: 52.37, lng: 4.9 }), "NL");
  assert.equal(countryAt({ lat: -33.87, lng: 151.2 }), "AU");
  assert.equal(countryAt({ lat: 1.3, lng: 103.85 }), "SG");
  assert.equal(countryAt({ lat: 1.4927, lng: 103.7414 }), "MY", "Johor Bahru lies across the strait");
  assert.equal(countryAt({ lat: 0, lng: -30 }), undefined);
  assert.equal(countryAt({ lat: 91, lng: 0 }), undefined);
  assert.equal(countryAt({ lat: NaN, lng: 0 }), undefined);
  assert.equal(countryAt(undefined), undefined);
  // A harbour just outside the coarse coastline still belongs to the nearest catalogue place.
  assert.equal(countryAt({ lat: 52.37, lng: 4.5 }), "NL");
});

test("Silhouettes exist for every drawn country and not for countries without a polygon", () => {
  for (const shape of countryShapes()) assert.match(silhouette(shape.code), /^M/, shape.code);
  assert.equal(silhouette("SG"), undefined);
  assert.notEqual(silhouette("FR"), silhouette("NL"));
});

test("Every catalogue country has clues with valid languages and the known driving side", () => {
  const languages = new Intl.DisplayNames(["en"], { type: "language" });
  const scripts = new Intl.DisplayNames(["en"], { type: "script" });
  for (const code of playableCountries()) {
    assert(hasClues(code), code + " has no clues");
    const data = facts[code];
    assert(data.languages.length > 0);
    for (const language of data.languages) assert.notEqual(languages.of(language), language, code + " " + language);
    for (const script of data.scripts ?? []) assert.match(scripts.of(script), /\S/, code + " " + script);
    if (data.letters) assert.doesNotMatch(data.letters, /[a-zA-Z]{2}/, code + " lists words instead of letters");
  }
  const left = Object.keys(facts).filter(code => facts[code].side === "left").sort();
  assert.deepEqual(left, ["AU", "BW", "GB", "ID", "IE", "IN", "JP", "KE", "LS", "MY", "NZ", "SG", "SZ", "TH", "ZA"]);
  for (const code of Object.keys(facts)) assert(playableCountries().includes(code), code + " is not in the catalogue");
  // The sun clue only applies in the temperate zone of each hemisphere.
  for (const [code, data] of Object.entries(facts)) {
    if (!data.sun) continue;
    const places = worldAreas.filter(area => area.country === code);
    const latitude = places.reduce((sum, area) => sum + area.lat, 0) / places.length;
    assert.equal(data.sun === "north", latitude < 0, code);
    assert(Math.abs(latitude) > 23.5 || code === "AU", code + " lies in the tropics");
  }
});

test("Comparing countries lists the clues that differ and the ones that do not", () => {
  const dutchBelgian = compare("NL", "BE");
  assert(dutchBelgian.differ.includes("languages"));
  assert(dutchBelgian.alike.includes("side"));
  const britishIrish = compare("GB", "IE");
  assert(britishIrish.alike.includes("side") && britishIrish.alike.includes("sun"));
  assert(britishIrish.differ.includes("languages"));
  const germanAustrian = compare("DE", "AT");
  assert.deepEqual(germanAustrian.differ, [], "These two cannot be told apart by the stored clues");
  assert.deepEqual(germanAustrian.alike, ["side", "languages", "letters", "sun"], "clues neither country has are left out");
  assert.equal(compare("DE", "ZZ").known, false);
  assert(compare("JP", "TH").differ.includes("languages"));
});

const individual = (extra = {}) => JSON.stringify({
  title: "Omgeving van Berlin", played: "2026-03-01T10:00:00.000Z", individual: true,
  actual: { lat: 52.52, lng: 13.4 }, guess: { lat: 48.2, lng: 16.4 }, km: 520.5, hints: 2, steps: 12, note: "Lanen",
  world: { place: "Berlin", country: "DE" }, ...extra,
});

test("Saved rounds load with their answer and guessed country, and unreadable ones are skipped", () => {
  const storage = memory({
    [atlasPrefix + "1"]: individual(),
    [atlasPrefix + "2"]: individual({ world: undefined, title: "Dorp", actual: { lat: 48.85, lng: 2.35 }, guess: { lat: 0, lng: -30 } }),
    [atlasPrefix + "3"]: individual({ individual: false }),
    [atlasPrefix + "4"]: "{",
    [atlasPrefix + "5"]: individual({ played: "nope" }),
    [atlasPrefix + "6"]: individual({ km: -4, hints: "x", steps: -3, note: 7, actual: { lat: 200, lng: 0 }, guess: undefined }),
    [atlasPrefix + "7"]: individual({ game: { halfScore: 17.5 } }),
    [atlasPrefix + "8"]: individual({ game: { halfScore: -1 } }),
    [atlasPrefix + "9"]: individual({ world: undefined, actual: undefined, near: { lat: 48.85, lng: 2.35 } }),
    other: individual(),
  });
  const rounds = loadRounds(storage).sort((a, b) => a.id.localeCompare(b.id));
  assert.deepEqual(rounds.map(row => row.id), [1, 2, 6, 7, 8, 9].map(n => atlasPrefix + n));
  assert.deepEqual(rounds.map(row => row.halfScore), [undefined, undefined, undefined, 17.5, undefined, undefined]);
  assert.deepEqual([rounds[0].country, rounds[0].guessed, rounds[0].place, rounds[0].km, rounds[0].hints, rounds[0].note],
    ["DE", "AT", "Berlin", 520.5, 2, "Lanen"]);
  assert.deepEqual(rounds.map(row => row.steps), [12, 12, 0, 12, 12, 12], "steps are carried; invalid counts become 0");
  assert.deepEqual([rounds[1].country, rounds[1].guessed, rounds[1].place], ["FR", undefined, undefined]);
  assert.equal(rounds[5].country, "FR", "a point near the start is enough for the country");
  assert.deepEqual([rounds[2].km, rounds[2].hints, rounds[2].note, rounds[2].actual, rounds[2].country], [undefined, 0, "", undefined, "DE"]);
  assert.deepEqual(loadRounds(memory()), []);
  assert.deepEqual(loadRounds({ get length() { throw Error("Blocked"); } }), []);
});

test("Journal notes round-trip, are limited, dropped when empty and survive broken or full storage", () => {
  const storage = memory();
  assert.deepEqual(readJournal(storage), {});
  const note = { text: "Brede lanen", revisit: false, title: "Berlin", place: "Berlin", country: "DE", updated: 0 };
  assert.equal(saveJournalNote("W:DE:Berlin", note, storage), true);
  assert.equal(readJournal(storage)["W:DE:Berlin"].text, "Brede lanen");
  assert.equal(saveJournalNote("W:DE:Berlin", { ...note, text: "x".repeat(journalLimit + 50) }, storage), true);
  assert.equal(readJournal(storage)["W:DE:Berlin"].text.length, journalLimit);
  assert.equal(saveJournalNote("T:Texel", { ...note, text: "  ", revisit: true, title: "Texel", place: undefined, country: undefined }, storage), true);
  assert.equal(readJournal(storage)["T:Texel"].revisit, true, "a revisit mark is kept without text");
  assert.equal(saveJournalNote("W:DE:Berlin", { ...note, text: "" }, storage), true);
  assert.deepEqual(Object.keys(readJournal(storage)), ["T:Texel"]);
  storage.setItem(journalKey, JSON.stringify({ a: { text: 1 }, b: null, "T:Ok": { text: "ok", title: "Ok", country: "xx", revisit: "yes" } }));
  assert.deepEqual(readJournal(storage), { "T:Ok": { text: "ok", revisit: false, title: "Ok", place: undefined, country: undefined, updated: 0 } });
  storage.setItem(journalKey, "[1]");
  assert.deepEqual(readJournal(storage), {});
  storage.setItem(journalKey, "{");
  assert.deepEqual(readJournal(storage), {});
  assert.equal(saveJournalNote("x", note, full), false);
  assert.equal(saveJournalNote("x", note, undefined), false);
  assert.equal(clearJournal(full), false);
  assert.equal(clearJournal(storage), true);
  assert.equal(storage.getItem(journalKey), null);
});

test("Quiz results are counted per country and invalid rows are ignored", () => {
  const storage = memory();
  assert.equal(recordQuiz("NL", true, storage), true);
  assert.equal(recordQuiz("NL", false, storage), true);
  assert.equal(recordQuiz("nl", true, storage), false);
  assert.equal(recordQuiz("NL", true, full), false);
  assert.deepEqual(readQuiz(storage), { NL: { asked: 2, correct: 1 } });
  storage.setItem(quizKey, JSON.stringify({ NL: { asked: 2, correct: 3 }, BE: { asked: 1.5, correct: 1 }, FR: { asked: 4, correct: 4 }, x: { asked: 1, correct: 1 }, ES: { asked: 0, correct: 0 }, IT: { asked: -1, correct: -1 } }));
  assert.deepEqual(readQuiz(storage), { FR: { asked: 4, correct: 4 } }, "rows without a single question are malformed");
  assert.equal(clearQuiz(storage), true);
  assert.deepEqual(readQuiz(storage), {});
});

function seeded(seed) {
  let state = seed;
  return () => { state = (state * 1664525 + 1013904223) % 2 ** 32; return state / 2 ** 32; };
}

test("Quiz questions offer the right answer among nearby countries and never repeat the previous one", () => {
  const pool = quizPool(playableCountries());
  assert(!pool.includes("SG"), "no polygon, no shape question");
  assert(pool.length > 50);
  const random = seeded(7);
  let previous;
  const kinds = new Set();
  for (let i = 0; i < 200; i++) {
    const question = makeQuestion(pool, { random, previous });
    assert.notEqual(question.country, previous);
    assert.equal(question.options.length, 4);
    assert.equal(new Set(question.options).size, 4);
    assert(question.options.includes(question.country));
    kinds.add(question.kind);
    previous = question.country;
  }
  assert.deepEqual([...kinds].sort(), ["place", "shape"]);
  const neighbours = makeQuestion(pool, { random: seeded(3), kind: "shape", weights: new Map([["NL", 1e9]]) });
  assert.equal(neighbours.country, "NL");
  for (const code of neighbours.options) assert(["NL", "BE", "DE", "GB", "FR", "DK", "LU", "NO", "CH", "CZ", "PL", "AT", "IE", "SE"].includes(code), code);
  assert.equal(makeQuestion(["NL"]), undefined);
  assert.equal(makeQuestion(["NL", "BE"], { random: seeded(1) }).options.length, 2);
});

test("Quiz weights favour countries missed in rounds or in earlier quizzes", () => {
  const weights = quizWeights(["AA", "BB", "CC", "DD"],
    [{ country: "AA" }, { country: "BB" }], { CC: { asked: 4, correct: 0 }, DD: { asked: 4, correct: 4 } });
  assert(weights.get("AA") > weights.get("BB"));
  assert(weights.get("BB") > 1);
  assert(weights.get("CC") > weights.get("DD"));
  assert.equal(weights.get("DD"), 1);
  // Malformed local data with nothing asked must not turn a weight into NaN.
  const odd = quizWeights(["AA", "BB"], [], { AA: { asked: 0, correct: 0 } });
  assert.equal(odd.get("AA"), 1);
  assert.equal(Number.isNaN(odd.get("BB")), false);
  const pool = quizPool(playableCountries());
  const malformed = quizWeights(pool, [], { NL: { asked: 0, correct: 0 }, BE: { asked: 2, correct: 1 } });
  assert([...malformed.values()].every(Number.isFinite));
  for (let i = 0; i < 50; i++) assert(pool.includes(makeQuestion(pool, { random: seeded(i), weights: malformed }).country));
});
