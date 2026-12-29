import { earthRadius } from "../game/game.ts";
import { worldAreas, type WorldArea } from "../game/locations.ts";
import { catalogueVersion } from "../game/version.ts";

export const maxRounds = 5;
const maxLength = 128;
const prefix = "C1-" + catalogueVersion;
const maxMetres = Math.round(Math.PI * earthRadius * 1000);

function check(valid: boolean) {
  if (!valid) throw Error("Invalid challenge or result");
}

// Catch transcription mistakes. Players can still make their own codes.
function seal(body: string) {
  let sum = 0;
  for (const char of body) sum = (sum * 31 + char.charCodeAt(0)) >>> 0;
  return body + "-" + sum.toString(36);
}

export function encodeChallenge(ids: number[]) {
  check(ids.length >= 1 && ids.length <= maxRounds && new Set(ids).size === ids.length);
  check(ids.every(id => Number.isInteger(id) && !!worldAreas[id]));
  return seal([prefix, ...ids.map(id => id.toString(36))].join("-"));
}

export function decodeChallenge(code: string): WorldArea[] {
  check(typeof code === "string" && code.length <= maxLength);
  const ids = code.split("-").slice(2, -1).map(token => parseInt(token, 36));
  check(encodeChallenge(ids) === code);
  return ids.map(id => worldAreas[id]);
}

function rounds(game: string) {
  if (!game.startsWith("daily:")) return decodeChallenge(game).length;
  const day = game.slice(6);
  const date = new Date(day);
  check(/^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === day);
  return 1;
}

function result(game: string, metres: number[]) {
  check(metres.length === rounds(game));
  check(metres.every(n => Number.isInteger(n) && n >= 0 && n <= maxMetres));
  return seal(["R1", game, ...metres].join("."));
}

export function encodeResult(game: string, distances: number[]) {
  check(distances.every(km => Number.isFinite(km) && km >= 0 && km <= Math.PI * earthRadius));
  return result(game, distances.map(km => Math.round(km * 1000)));
}

export function decodeResult(code: string) {
  check(typeof code === "string" && code.length <= maxLength);
  const [, game, ...values] = code.slice(0, code.lastIndexOf("-")).split(".");
  const metres = values.map(Number);
  check(!!game && result(game, metres) === code);
  return { game, metres, total: metres.reduce((sum, n) => sum + n, 0) };
}
