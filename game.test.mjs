import { test } from "node:test";
import assert from "node:assert/strict";
import { distance, draw } from "./game.ts";
test("Afstanden in km, ook rond de datumgrens en bij tegenvoeters", () => {
  const origin = { lat: 0, lng: 0 };
  assert.equal(distance(origin, origin), 0);
  assert.equal(Math.round(distance(origin, { lat: 0, lng: 180 })), 20015);
  assert.equal(
    Math.round(distance({ lat: 0, lng: 179 }, { lat: 0, lng: -179 })),
    222,
  );
  assert.equal(
    Math.round(distance({ lat: 52.37, lng: 4.9 }, { lat: 48.86, lng: 2.35 })),
    430,
  );
});
test("Trekking zonder herhaling laat de oorspronkelijke kaart intact", () => {
  const pool = [1, 2, 3, 4];
  assert.equal(new Set(draw(pool, 3)).size, 3);
  assert.deepEqual(pool, [1, 2, 3, 4]);
  assert.throws(() => draw(pool, 5));
});
