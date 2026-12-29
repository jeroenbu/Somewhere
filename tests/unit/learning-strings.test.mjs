import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dictionaries } from "../../src/i18n/i18n.ts";
import { learningStrings } from "../../src/learning/strings.ts";
import { dimensionLabels, noteTexts } from "../../src/learning/view.ts";
import { lt } from "../../src/learning/text.ts";

const shared = new Map(dictionaries.flatMap(dictionary => Object.entries(dictionary)));
const slots = text => (text.match(/\{\w+\}/g) ?? []).sort();
const known = text => learningStrings[text] || shared.has(text);

test("Each learning text has English, German and French with the same placeholders", () => {
  for (const [source, translations] of Object.entries(learningStrings)) {
    assert.equal(translations.length, 3, source);
    for (const value of translations) {
      assert.ok(value.trim(), source);
      assert.deepEqual(slots(value), slots(source), source);
    }
  }
});

test("Learning texts do not repeat the shared dictionaries", () => {
  for (const source of Object.keys(learningStrings)) assert(!shared.has(source), source);
});

test("Every text the learning code asks for is translated, and none is left over", () => {
  const files = readdirSync("src/learning").filter(name => name.endsWith(".ts") && name !== "strings.ts");
  const code = [...files.map(name => readFileSync("src/learning/" + name, "utf8")), readFileSync("src/atlas.ts", "utf8")].join("\n");
  const used = new Set();
  for (const match of code.matchAll(/\blt\(\s*("(?:[^"\\]|\\.)*")/g)) used.add(JSON.parse(match[1]));
  // Labels passed through variables: tab names, plural forms and metric names.
  for (const match of code.matchAll(/\[\s*"[a-z]+",\s*("(?:[^"\\]|\\.)*")\s*\]/g)) if (known(JSON.parse(match[1]))) used.add(JSON.parse(match[1]));
  for (const match of code.matchAll(/plural\([^,]+,\s*("(?:[^"\\]|\\.)*"),\s*("(?:[^"\\]|\\.)*")/g)) {
    used.add(JSON.parse(match[1]));
    used.add(JSON.parse(match[2]));
  }
  for (const text of [...Object.values(noteTexts), ...Object.values(dimensionLabels)]) used.add(text);
  for (const text of used) assert(known(text), "Missing translation: " + text);
  const unused = Object.keys(learningStrings).filter(text => !used.has(text));
  assert.deepEqual(unused, []);
});

test("Learning texts fill placeholders and fall back to the shared dictionary", () => {
  assert.equal(lt("Antwoorden"), "Antwoorden");
  assert.equal(lt("{n} rondes", { n: 3 }), "3 rondes");
  assert.equal(lt("{n} rondes"), "{n} rondes");
  assert.equal(lt("Land"), "Land");
  assert.equal(lt("Een tekst die nergens staat"), "Een tekst die nergens staat");
});
