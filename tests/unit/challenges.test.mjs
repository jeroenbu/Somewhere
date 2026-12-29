import test from "node:test";
import assert from "node:assert/strict";
import { worldAreas } from "../../src/game/locations.ts";
import { earthRadius } from "../../src/game/game.ts";
import { decodeChallenge, decodeResult, encodeChallenge, encodeResult } from "../../src/challenges/codes.ts";

test("World IDs round-trip in play order with their catalogue version", () => {
  for (const ids of [[0], [worldAreas.length - 1, 0, 5, 23, 10]]) {
    const code = encodeChallenge(ids);
    assert.match(code, /^[a-zA-Z0-9-]+$/);
    assert.deepEqual(decodeChallenge(code), ids.map(id => worldAreas[id]));
  }
  assert.equal(encodeChallenge([0, 5]), "C1-v1-0-5-1jnxjvp");
});

test("reject invalid selections, corrupted, outdated and oversized codes", () => {
  for (const ids of [[], [0, 1, 2, 3, 4, 5], [0, 0], [worldAreas.length], [-1], [1.2], [NaN]])
    assert.throws(() => encodeChallenge(ids));
  const code = encodeChallenge([0]);
  for (const input of ["", null, code.slice(1), code.replace("v1", "v2"), code.replace("-0-", "-1-"),
    code + "\n", "a".repeat(129), code + ".note"]) assert.throws(() => decodeChallenge(input));
});

test("compare integer metres with the same rounding per round", () => {
  const game = encodeChallenge([8, 4, 2]);
  const result = encodeResult(game, [0.0004, 0.0006, 12.3456]);
  assert.deepEqual(decodeResult(result), { game, metres: [0, 1, 12346], total: 12347 });
  assert.throws(() => decodeResult(result.replace("12346", "12345")));
  assert.throws(() => decodeResult(game));
  assert.throws(() => encodeResult(game, [1]));
  const day = "daily:2024-02-29";
  assert.equal(decodeResult(encodeResult(day, [Math.PI * earthRadius])).total, 20015114);
  for (const invalid of ["daily:2025-02-29", "daily:2026-1-1", "daily:invalid", "unknown"])
    assert.throws(() => encodeResult(invalid, [1]));
  for (const values of [[], [1, 2], [-0.0001], [Infinity], [NaN], [20016]])
    assert.throws(() => encodeResult(day, values));
});
