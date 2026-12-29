import { test } from "node:test";
import assert from "node:assert/strict";
import { facts } from "../../src/learning/clues.ts";
import { makeQuestion } from "../../src/learning/quiz.ts";

test("Street clues always have a distinct answer among four choices", () => {
  const pool = Object.keys(facts);
  for (const [country, answer] of Object.entries(facts)) {
    if (!answer.letters) continue;
    const question = makeQuestion([country, ...pool.filter(code => code !== country)], { kind: "clues", random: () => 0 });
    assert.equal(question.country, country);
    assert.equal(new Set(question.options).size, 4);
    assert(question.options.includes(country));
    for (const code of question.options) {
      if (code === country) continue;
      const other = facts[code];
      if (answer.side !== other.side || (answer.sun && other.sun && answer.sun !== other.sun)) continue;
      assert(other.letters && answer.letters.split(" ").some(letter => !other.letters.includes(letter)));
      assert(!answer.languages.some(language => other.languages.includes(language)));
    }
  }
});

test("Street clues skip ambiguous choices and avoid repeating the last country", () => {
  for (const pool of [["DE", "AT"], ["DK", "NO"], ["AR", "CL"], ["NL", "GB"]]) {
    assert.equal(makeQuestion(pool, { kind: "clues" }), undefined);
  }
  assert.equal(makeQuestion(["DE", "GB"], { previous: "DE", kind: "clues" }), undefined);
});
