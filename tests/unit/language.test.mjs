import { test } from "node:test";
import assert from "node:assert/strict";
import { dictionaries } from "../../src/i18n/i18n.ts";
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
