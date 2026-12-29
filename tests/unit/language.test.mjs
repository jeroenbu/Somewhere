import { test } from "node:test";
import assert from "node:assert/strict";
import { uiStrings } from "../../src/i18n/ui-strings.ts";
import { groupStrings } from "../../src/i18n/group-strings.ts";
import { placeStrings } from "../../src/i18n/place-strings.ts";
import { archiveStrings } from "../../src/i18n/archive-strings.ts";
import { archive, referencePrint } from "../../data/history/archive.ts";
import { pools } from "../../src/game/locations.ts";

test("Each translation has one source, three translations and matching placeholders", () => {
  const keys = new Set();
  const slots = text => (text.match(/\{\w+\}/g) ?? []).sort();
  for (const dictionary of [uiStrings, groupStrings, placeStrings, archiveStrings]) {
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
