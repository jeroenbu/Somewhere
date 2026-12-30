import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { dictionaries, distanceText } from "../../src/i18n/i18n.ts";
import { archive, referencePrint } from "../../data/history/archive.ts";
import { pools } from "../../src/game/locations.ts";

test("Each translation has one source, three translations and matching placeholders", () => {
  const keys = new Set();
  const slots = text => (text.match(/\{\w+\}/g) ?? []).sort();
  for (const dictionary of dictionaries) {
    for (const [source, translations] of Object.entries(dictionary)) {
      assert(!keys.has(source), source);
      keys.add(source);
      assert.equal(translations.length, 3);
      for (const value of translations) {
        assert.ok(value.trim());
        assert.deepEqual(slots(value), slots(source), source);
      }
    }
  }
  for (const photo of [...archive, referencePrint]) {
    assert(keys.has(photo.alt), photo.alt);
    assert(keys.has(photo.note), photo.note);
  }
  for (const place of Object.values(pools).flat()) assert(keys.has(place.clue), place.title);
});

test("Menu, map selectors and literal translation calls have a dictionary entry", () => {
  const keys = new Set(dictionaries.flatMap(dictionary => Object.keys(dictionary)));
  const source = new URL("../../src/", import.meta.url);
  const missing = new Set();
  const check = label => { if (!keys.has(label)) missing.add(label); };
  for (const file of readdirSync(source, { recursive: true })) {
    if (!file.endsWith(".ts")) continue;
    const code = readFileSync(new URL(file.replaceAll("\\", "/"), source), "utf8");
    for (const [, label] of code.matchAll(/\bt\("([^"]+)"/g)) check(label);
  }
  const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
  for (const [, raw] of html.matchAll(/>([^<>]+)</g)) {
    const label = raw.trim().replace(/\s+/g, " ");
    if (/[A-Za-z]/.test(label) && !/^(Somewhere|[A-Z]{2} · .*|[.0-9]+ km)$/.test(label)) check(label);
  }
  for (const name of Object.keys(pools)) check(name);
  assert.deepEqual([...missing], []);
});

test("short distances read in metres", () => {
  const plain = text => text.replace(/[.,]/g, "·");
  assert.deepEqual([0, .0124, .9994].map(km => distanceText(km)), ["0 m", "12 m", "999 m"]);
  assert.deepEqual([.9996, 1, 1.25, 77.4].map(km => plain(distanceText(km))), ["1 km", "1 km", "1·3 km", "77·4 km"]);
  assert.equal(distanceText(520.4, 0), "520 km");
  // On its way to a distance in kilometres, a counter starts in kilometres.
  assert.equal(plain(distanceText(.5, 1, 77)), "0·5 km");
});
