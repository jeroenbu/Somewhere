import type { WorldArea } from "./locations.ts";

export const earthRadius = 6371.0088;
export type Point = { lat: number; lng: number };
export function distance(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const hav = (x: number) => Math.sin((x * rad) / 2) ** 2;
  const h =
    hav(a.lat - b.lat) +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * hav(a.lng - b.lng);
  return 2 * earthRadius * Math.asin(Math.sqrt(Math.min(1, h)));
}
export function draw<T>(pool: T[], count: number, random = Math.random) {
  const remaining = pool.slice();
  if (count > pool.length) throw Error("Onvoldoende locaties");
  return Array.from(
    { length: count },
    () => remaining.splice(Math.floor(random() * remaining.length), 1)[0],
  );
}
export function dailyIndex(count: number, now = new Date()) {
  if (!Number.isInteger(count) || count < 1) throw RangeError("Lege of ongeldige selectie");
  const day = Math.floor(now.getTime() / 86_400_000);
  return ((day % count) + count) % count;
}

export function withinRadius(guess: Point, actual: Point, radius: number) {
  return distance(guess, actual) <= radius;
}
export type Answer = { pin?: Point };
export type Score = { km: number };

export function validAnswer(answer: Answer) {
  const pin = answer?.pin;
  return !!pin && Number.isFinite(pin.lat) && Number.isFinite(pin.lng)
    && Math.abs(pin.lat) <= 90 && Math.abs(pin.lng) <= 180;
}

export function scoreAnswer(answer: Answer, actual: Point): Score {
  return { km: distance(answer.pin!, actual) };
}

export function addScore(total: Score, round: Score): Score {
  return { km: total.km + round.km };
}

// The host keeps individual answers private until the last player submits.
export class Ballot {
  proposals = new Map<number, Answer>();
  votes = new Map<number, Answer>();
  selected?: number;
  revision = 0;

  propose(id: number, answer: Answer) {
    this.proposals.set(id, answer);
    this.select(id);
  }

  select(id: number) {
    if (!this.proposals.has(id)) return;
    this.selected = id;
    this.votes.clear();
    this.revision++;
  }

  confirm(id: number, revision: number) {
    const chosen = this.proposals.get(this.selected!);
    if (chosen && revision === this.revision) this.votes.set(id, chosen);
  }

  leave(id: number) {
    this.proposals.delete(id);
    this.votes.delete(id);
    if (this.selected === id) {
      this.selected = undefined;
      this.votes.clear();
      this.revision++;
    }
  }
}

export type Difficulty = "mixed" | "easy" | "hard";
export const historyLimit = 200;

// Newest entries come last. Pick the continent and country before sampling
// a point so that densely mapped countries don't dominate the game.
export function pickWorld(pool: WorldArea[], recent: WorldArea[], difficulty: Difficulty,
  tried: WorldArea[] = [], random = Math.random): WorldArea {
  const excluded = new Set([...recent.slice(-historyLimit), ...tried].map(p => p.id));
  const last = recent.slice(-25);
  const continents = new Set(recent.slice(-4).map(p => p.continent));
  const countries = new Set([...recent.slice(-10), ...tried].map(p => p.country));
  const kinds = new Set<string>(recent.slice(-3).map(p => p.kind));
  const shuffle = <T>(values: T[]) => draw(values, values.length, random);
  const eligible = pool.filter(p => difficulty === "mixed" || p.kind === (difficulty === "easy" ? "city" : "road"));
  const fresh = eligible.filter(p => !excluded.has(p.id));
  function groupBy(areas: WorldArea[], key: (p: WorldArea) => string) {
    const groups = new Map<string, WorldArea[]>();
    for (const p of areas) {
      const value = key(p);
      if (!groups.has(value)) groups.set(value, []);
      groups.get(value)!.push(p);
    }
    return groups;
  }
  const regions = groupBy(fresh, p => p.continent);
  const order = shuffle([...regions.keys()]).sort((a,b) => Number(continents.has(a)) - Number(continents.has(b)));
  for (const region of order) {
    const areas = regions.get(region)!;
    const types = groupBy(areas, p => p.kind);
    const variety = shuffle([...types.keys()]).sort((a,b) => Number(kinds.has(a)) - Number(kinds.has(b)));
    for (const type of variety) {
      const byCountry = groupBy(types.get(type)!, p => p.country);
      const codes = shuffle([...byCountry.keys()]).sort((a,b) => Number(countries.has(a)) - Number(countries.has(b)));
      for (const code of codes) {
        const choices = byCountry.get(code)!;
        while (choices.length) {
          const index = Math.floor(random() * choices.length);
          const candidate = choices[index];
          choices[index] = choices.at(-1)!;
          choices.pop();
          if (last.every(p => distance(p, candidate) >= 20)) return candidate;
        }
      }
    }
  }
  // Small custom catalogues may exhaust the separation or history window.
  const fallback = fresh[0] ?? recent.find(p => eligible.includes(p) && !tried.includes(p));
  if (!fallback) throw RangeError("No matching World area");
  return fallback;
}

export function searchPoint(area: WorldArea, random = Math.random): Point {
  const radius = { city: 1.5, town: 0.5, edge: 0.3, road: 0.15 }[area.kind];
  const angle = random() * 2 * Math.PI;
  const delta = Math.sqrt(random()) * radius / earthRadius * 180 / Math.PI;
  const lng = area.lng + delta * Math.sin(angle) / Math.cos(area.lat * Math.PI / 180);
  return { lat: area.lat + delta * Math.cos(angle), lng: (lng + 540) % 360 - 180 };
}

// A reproducible stream per UTC day, independent of local history and language.
export function dailyRandom(now = new Date()) {
  let state = dailyIndex(2 ** 32, now);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = Math.imul(state ^ (state >>> 15), state | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 2 ** 32;
  };
}

// Give a rough search radius around a different city without naming the target.
export function nearbyCity(area: WorldArea, pool: WorldArea[]) {
  let nearest: WorldArea | undefined;
  let km = 300;
  for (const city of pool) {
    if (city.kind !== "city" || city.country !== area.country || city.title === area.title) continue;
    const d = distance(area, city);
    if (d >= 20 && d < km) {
      nearest = city;
      km = d;
    }
  }
  // Allow for the search offset and panorama radius before rounding up.
  if (nearest) return { city: nearest.title, radius: Math.ceil((km + 4) / 50) * 50 };
}
