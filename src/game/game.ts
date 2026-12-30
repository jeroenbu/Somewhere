import type { Road, Catalogue, Region, ListArea, Place, WorldArea } from "./locations.ts";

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
// One jump replaces fifty-odd steps for a fixed, lower charge.
export const jump = { metres: 500, cost: 10 } as const;

// Follow a great-circle bearing from the current panorama, not the round start.
export function ahead(origin: Point, heading: number, metres: number): Point {
  const rad = Math.PI / 180;
  const lat = origin.lat * rad;
  const bearing = heading * rad;
  const arc = metres / (1000 * earthRadius);
  const next = Math.asin(Math.sin(lat) * Math.cos(arc) + Math.cos(lat) * Math.sin(arc) * Math.cos(bearing));
  const delta = Math.atan2(Math.sin(bearing) * Math.sin(arc) * Math.cos(lat),
    Math.cos(arc) - Math.sin(lat) * Math.sin(next));
  return { lat: next / rad, lng: (origin.lng + delta / rad + 540) % 360 - 180 };
}

export function draw<T>(pool: T[], count: number, random = Math.random) {
  const remaining = pool.slice();
  if (count > pool.length) throw Error("Onvoldoende locaties");
  return Array.from(
    { length: count },
    () => remaining.splice(Math.floor(random() * remaining.length), 1)[0],
  );
}
// Newest first. Keep the last start out even when missing imagery forces retries.
// Prefer fresh areas and fall back to the least recently visited ones on short trips.
export function curatedOrder(pool: Place[], recent: string[], random = Math.random) {
  const last = [...new Set(recent.filter(title => pool.some(p => p.title === title)))];
  const cooldown = Math.min(10, pool.length - 1);
  function rank(place: Place) {
    const index = last.indexOf(place.title);
    return index < 0 || index >= cooldown ? 0 : cooldown - index;
  }
  return draw(pool, pool.length, random)
    .filter(p => p.title !== last[0] || pool.length === 1)
    .sort((a, b) => rank(a) - rank(b));
}

export function dailyIndex(count: number, now = new Date()) {
  if (!Number.isInteger(count) || count < 1) throw RangeError("Lege of ongeldige selectie");
  const day = Math.floor(now.getTime() / 86_400_000);
  return ((day % count) + count) % count;
}

export function withinRadius(guess: Point, actual: Point, radius: number) {
  return distance(guess, actual) <= radius;
}
export function countryGuess(run: number, best: number, guess: string, country: string) {
  const correct = guess === country;
  const length = run + Number(correct);
  return { correct, length, best: Math.max(best, length) };
}

export const circleRadii = [250, 750, 1500, 3000];
export type SearchCircle = { center: Point; radius: number; hit: boolean };
export function validCircle(center: Point, radius: number) {
  return validAnswer({ pin: center }) && circleRadii.includes(radius);
}

export class Bullseye {
  readonly circles = new Map<number, SearchCircle>();
  probe(player: number, center: Point, radius: number, start: Point) {
    if (this.circles.has(player) || !validCircle(center, radius)) return;
    const circle = { center: { lat: center.lat, lng: center.lng }, radius, hit: withinRadius(center, start, radius) };
    this.circles.set(player, circle);
    return circle;
  }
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
export const separationMetres = 500;
// Within a village 500 m is far, so starts may lie closer together on maps with a
// diagonal under 100 km.
export const separationOf = (halfScore: number) => Math.min(separationMetres, Math.max(100, halfScore * 100));
// The distance to the closest recent start.
export const spacing = (point: Point, recent: Point[]) => Math.min(...recent.map(p => distance(p, point) * 1000));
export const freshStart = (point: Point, recent: Point[], metres = separationMetres) => spacing(point, recent) >= metres;

type WorldIndex = {
  eligible: WorldArea[];
  regions: Map<string, Map<string, Map<string, WorldArea[]>>>;
};
const indexes = new WeakMap<WorldArea[], Map<Difficulty, WorldIndex>>();
function worldIndex(pool: WorldArea[], difficulty: Difficulty): WorldIndex {
  if (!indexes.has(pool)) indexes.set(pool, new Map());
  const cache = indexes.get(pool)!;
  const cached = cache.get(difficulty);
  if (cached) return cached;
  const eligible = pool.filter(p => difficulty === "mixed" || p.kind === (difficulty === "easy" ? "city" : "road"));
  function groupBy(areas: WorldArea[], key: (p: WorldArea) => string) {
    const groups = new Map<string, WorldArea[]>();
    for (const p of areas) {
      const value = key(p);
      if (!groups.has(value)) groups.set(value, []);
      groups.get(value)!.push(p);
    }
    return groups;
  }
  const regions: WorldIndex["regions"] = new Map();
  for (const [region, areas] of groupBy(eligible, p => p.continent)) {
    const kinds = new Map<string, Map<string, WorldArea[]>>();
    for (const [kind, points] of groupBy(areas, p => p.kind)) {
      kinds.set(kind, groupBy(points, p => p.country));
    }
    regions.set(region, kinds);
  }
  const index = { eligible, regions };
  cache.set(difficulty, index);
  return index;
}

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
  const { eligible, regions } = worldIndex(pool, difficulty);
  const order = shuffle([...regions.keys()]).sort((a,b) => Number(continents.has(a)) - Number(continents.has(b)));
  for (const region of order) {
    const types = regions.get(region)!;
    const variety = shuffle([...types.keys()]).sort((a,b) => Number(kinds.has(a)) - Number(kinds.has(b)));
    for (const type of variety) {
      const byCountry = types.get(type)!;
      const codes = shuffle([...byCountry.keys()]).sort((a,b) => Number(countries.has(a)) - Number(countries.has(b)));
      for (const code of codes) {
        const choices = byCountry.get(code)!.filter(p => !excluded.has(p.id));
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
  const fallback = eligible.find(p => !excluded.has(p.id)) ?? recent.find(p => eligible.includes(p) && !tried.includes(p));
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
  return seededRandom(dailyIndex(2 ** 32, now));
}

export function seededRandom(seed: number) {
  let state = seed;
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

// Say where a point lies in relation to the closest catalogued city or town.
export function nearestPlace(point: Point, pool: WorldArea[]) {
  let area = pool[0];
  let km = Infinity;
  for (const place of pool) {
    if (place.kind !== "city" && place.kind !== "town") continue;
    const d = distance(place, point);
    if (d < km) {
      area = place;
      km = d;
    }
  }
  return { area, km, direction: compass(area, point) };
}

export const compassPoints = ["noorden", "noordoosten", "oosten", "zuidoosten", "zuiden", "zuidwesten", "westen", "noordwesten"] as const;
export type CompassPoint = typeof compassPoints[number];

// The initial great-circle bearing from one point to another, as one of eight compass points.
export function compass(from: Point, to: Point): CompassPoint {
  const rad = Math.PI / 180;
  const y = Math.sin((to.lng - from.lng) * rad) * Math.cos(to.lat * rad);
  const x = Math.cos(from.lat * rad) * Math.sin(to.lat * rad)
    - Math.sin(from.lat * rad) * Math.cos(to.lat * rad) * Math.cos((to.lng - from.lng) * rad);
  const bearing = (Math.atan2(y, x) / rad + 360) % 360;
  return compassPoints[Math.round(bearing / 45) % 8];
}

export type AreaDetail = { kind: WorldArea["kind"]; direction?: CompassPoint; km?: number; variant?: number };

// Several World areas can share a place name in one country: the centre, the
// outskirts and roads leading out of town. Name the kind, and when that still
// repeats, the distance and direction from the town itself (or from the middle
// of the group).
export function areaDetails(pool: WorldArea[]) {
  const groups = new Map<string, WorldArea[]>();
  for (const area of pool) {
    const key = area.country + "\u0000" + area.title;
    groups.set(key, [...groups.get(key) ?? [], area]);
  }
  const details = new Map<WorldArea, AreaDetail>();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const town = group.find(area => area.kind === "city" || area.kind === "town");
    const centre = town ?? {
      lat: group.reduce((sum, area) => sum + area.lat, 0) / group.length,
      lng: group.reduce((sum, area) => sum + area.lng, 0) / group.length,
    };
    for (const area of group) {
      const repeated = group.filter(other => other.kind === area.kind).length > 1;
      details.set(area, repeated && area !== town
        ? { kind: area.kind, direction: compass(centre, area), km: Math.max(1, Math.round(distance(centre, area))) }
        : { kind: area.kind });
    }
    // Number the rare areas that still read the same.
    const alike = new Map<string, WorldArea[]>();
    for (const area of group) {
      const { kind, direction, km } = details.get(area)!;
      const key = [kind, direction, km].join();
      alike.set(key, [...alike.get(key) ?? [], area]);
    }
    for (const same of alike.values()) {
      if (same.length > 1) same.forEach((area, i) => { details.get(area)!.variant = i + 1; });
    }
  }
  return details;
}

// The miss in kilometres that earns half the maximum on the World map.
export const worldHalfScore = 250;
// Smaller maps ask for more precision: a twentieth of the diagonal, so 17 km within
// the Netherlands. From the size of a continent on, the World scale applies.
type Box = { south: number; north: number; west: number; east: number };
const diagonal = (box: Box) => distance({ lat: box.south, lng: box.west }, { lat: box.north, lng: box.east });
export function halfScoreOf(bounds?: Box) {
  const size = bounds ? diagonal(bounds) : NaN;
  return Number.isNaN(size) ? worldHalfScore : Math.min(worldHalfScore, Math.max(1, Math.round(size / 2) / 10));
}

// Nobody can point out the spot of the camera car on the road, so a miss up to 25 metres is free.
// The World scale rounds that away already, which leaves its scores as they were.
const freeKm = .025;
// Keep assistance separate from accuracy.
export function points(km: number, steps = 0, jumpCost = 0, halfScore = worldHalfScore) {
  const miss = halfScore < worldHalfScore ? Math.max(0, km - freeKm) : km;
  return Math.max(0, Math.round(1000 / (1 + miss / halfScore)) - steps - jumpCost);
}

export type Performance = { km: number; hints: number; steps?: number; jumpCost?: number; halfScore?: number };

export function progress(newestFirst: Performance[]) {
  if (!newestFirst.length) return;
  const size = Math.min(5, Math.max(1, Math.floor(newestFirst.length / 2)));
  function average(start: number) {
    const rows = newestFirst.slice(start, start + size);
    return {
      score: Math.round(rows.reduce((total, row) => total + points(row.km, row.steps, row.jumpCost, row.halfScore), 0) / size),
      hints: rows.reduce((total, row) => total + row.hints, 0) / size,
    };
  }
  return { size, recent: average(0), previous: newestFirst.length > 1 ? average(size) : undefined };
}

export const descriptions = { unknown: "Nederlandse buurt", rural: "landelijke omgeving", urban: "dichte bebouwing", mixed: "gemengde bebouwing" };

export function settlement(density: number) {
  if (density < 0) return "unknown";
  if (density < 500) return "rural";
  return density >= 1500 ? "urban" : "mixed";
}

function matchesDensity(density: number, level: Difficulty) {
  return level === "mixed" || settlement(density) === (level === "easy" ? "urban" : "rural");
}

export function selectDutch(pool: ListArea[], keys: Set<string>, level: Difficulty) {
  return pool.filter(p => (!keys.size || keys.has("C:NL") || keys.has(p.code) || keys.has("P:" + p.province)
    || keys.has("M:" + p.municipality)) && matchesDensity(p.density, level));
}

// Even-odd membership handles islands and holes in the simplified boundaries.
export function insideArea(area: Pick<ListArea, "boundary" | "constraint">, point: Point) {
  if (area.constraint && !insideArea({ boundary: area.constraint }, point)) return false;
  const x = point.lng * 1e5, y = point.lat * 1e5;
  let inside = false;
  for (const ring of area.boundary) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const a = ring[i], b = ring[i + 1], c = ring[j], d = ring[j + 1];
      if ((b > y) !== (d > y) && x < a + (y - b) * (c - a) / (d - b)) inside = !inside;
    }
  }
  return inside;
}

function roadPoint([x, y, dx, dy]: Road, random: () => number) {
  const t = random() - 0.5;
  return { lng: (x + t * dx) / 1e5, lat: (y + t * dy) / 1e5 };
}

// Preserve the shared scene ID, reference town and 4 km hint allowance.
// Street View may return a panorama up to 1.5 km from the search point.
export function worldRoadPoint(area: WorldArea, pack: Record<string, Road[]>, random = Math.random) {
  const choices: Road[] = [];
  for (const roads of Object.values(pack)) {
    for (const road of roads) {
      const [x, y, , , rural] = road;
      if (!rural || Math.abs(y / 1e5 - area.lat) > 0.04) continue;
      if (distance(area, { lat: y / 1e5, lng: x / 1e5 }) <= 2.5) choices.push(road);
    }
  }
  if (!choices.length) return searchPoint(area, random);
  const road = choices[Math.floor(random() * choices.length)];
  const point = roadPoint(road, random);
  return distance(area, point) <= 2.5 ? point : { lng: road[0] / 1e5, lat: road[1] / 1e5 };
}

export function listPoint(area: ListArea, random = Math.random, recent: Point[] = [], metres = separationMetres): Point {
  const first = samplePoint(area, random);
  if (freshStart(first, recent, metres)) return first;
  // Try the full neighbourhood when its usual centre or road has already been used.
  const box = area.foreign ? undefined : listBounds([{ ...area, constraint: undefined }]);
  for (let i = 0; i < 32; i++) {
    const point = box ? {
      lat: box.south + random() * (box.north - box.south),
      lng: box.west + random() * (box.east - box.west),
    } : samplePoint(area, random);
    if (insideArea(area, point) && freshStart(point, recent, metres)) return point;
  }
  // An offset panorama may still qualify. Always check its actual position.
  return first;
}

function samplePoint(area: ListArea, random: () => number): Point {
  const local = area.localRoads;
  const road = area.road ?? (local && local[Math.floor(random() * local.length)]);
  if (road) {
    const point = roadPoint(road, random);
    if (insideArea(area, point)) return point;
    if (area.road) return { lat: area.lat, lng: area.lng };
  }
  const radius = area.foreign ? 0.008 : settlement(area.density) === "rural" ? 0.012 : 0.003;
  for (let i = 0; i < 12; i++) {
    const point = { lat: area.lat + (2 * random() - 1) * radius,
      lng: area.lng + (2 * random() - 1) * radius * 1.6 };
    if (insideArea(area, point)) return point;
  }
  return { lat: area.lat, lng: area.lng };
}

// Prefer unused areas before revisiting an area at a different location.
export function listCandidates(pool: ListArea[], recent: string[], random = Math.random, played: Place[] = []) {
  const byCode = new Map(pool.map(area => [area.code, area]));
  const past = recent.map(id => byCode.get(id.split("|")[0])).filter((area): area is ListArea => !!area);
  const used = new Set(past.map(p => p.code));
  const group = (p: ListArea) => p.group ?? p.province;
  const provinces = new Set(past.slice(0, 4).map(group));
  const towns = new Set([...past.slice(0, 12).map(p => p.municipality), ...recent.slice(0, 5)]);
  const candidates: ListArea[] = [];
  const prefer = <T>(items: T[], test: (item: T) => boolean) => {
    const matches = items.filter(test);
    return matches.length ? matches : items;
  };
  const pick = <T>(items: T[]) => items[Math.floor(random() * items.length)];
  let remaining = pool;
  for (let attempt = 0; attempt < 3 && pool.length; attempt++) {
    if (!remaining.length) remaining = pool;
    const unplayed = prefer(remaining, p => !played.includes(p) && !(p.roadGroup && played.some(q => (q as ListArea).roadGroup === p.roadGroup)));
    const available = prefer(unplayed, p => p !== past[0]);
    let choices = prefer(available, p => !used.has(p.code));
    if (choices.every(p => used.has(p.code))) {
      const oldest = past.findLast(p => choices.includes(p));
      if (oldest) choices = [oldest];
    }
    choices = prefer(choices, p => !!p.roadGroup || past.slice(0, 10).every(q => q.roadGroup || distance(p, q) >= 3));
    const province = pick(prefer([...new Set(choices.map(group))], p => !provinces.has(p)));
    const region = choices.filter(p => group(p) === province);
    const town = pick(prefer([...new Set(region.map(p => p.municipality))], name => !towns.has(name)));
    const options = region.filter(p => p.municipality === town);
    let ticket = random() * options.reduce((total, p) => total + (p.roadGroup?.count ?? 1), 0);
    const candidate = options.find(p => (ticket -= p.roadGroup?.count ?? 1) < 0)!;
    candidates.push(candidate);
    towns.add(town);
    provinces.add(province);
    remaining = remaining.filter(p => p !== candidate);
  }
  return candidates;
}

// The outlines without land far off: Valparaíso includes Easter Island, but that says
// nothing about how close a guess on the mainland is. Land with a catalogued place stays.
export function mainland(shape: number[][], places: Point[] = []) {
  if (shape.length < 2) return shape;
  const rings = shape.map(ring => {
    let sum = 0;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) sum += ring[j] * ring[i + 1] - ring[i] * ring[j + 1];
    return { ring, size: Math.abs(sum), box: listBounds([{ boundary: [ring] }]) };
  }).sort((a, b) => b.size - a.size);
  // Outlines are simplified, so a harbour can lie just outside.
  const margin = .02;
  const inhabited = new Set(places.map(({ lat, lng }) => rings.find(({ box }) =>
    lat >= box.south - margin && lat <= box.north + margin && lng >= box.west - margin && lng <= box.east + margin)));
  // A single place says too little about where the other starts are.
  const known = places.length > 1;
  const total = rings.reduce((sum, row) => sum + row.size, 0);
  const kept: number[][] = [];
  let covered = 0;
  for (const row of rings) {
    const small = covered >= total * .97;
    covered += row.size;
    if (!inhabited.has(row)) {
      const frame = kept.length ? listBounds([{ boundary: kept }]) : undefined;
      if (small || known && frame && gap(frame, row.box) > diagonal(frame)) continue;
    }
    kept.push(row.ring);
  }
  return kept;
}
// The distance between the closest edges of two boxes.
function gap(a: Box, b: Box) {
  const near = (low: number, high: number, from: number, to: number) => to < low ? [to, low] : from > high ? [high, from] : [low, low];
  const lat = near(a.south, a.north, b.south, b.north), lng = near(a.west, a.east, b.west, b.east);
  return distance({ lat: lat[0], lng: lng[0] }, { lat: lat[1], lng: lng[1] });
}

export function listBounds(areas: Pick<ListArea, "boundary" | "constraint">[]) {
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
  // Also measure around the date line, where Alaska continues past 180 degrees.
  const turn = 360e5;
  let shiftedWest = Infinity, shiftedEast = -Infinity;
  const shapes = new Set(areas.map(p => p.constraint ?? p.boundary));
  for (const shape of shapes) {
    for (const ring of shape) {
      for (let i = 0; i < ring.length; i += 2) {
        west = Math.min(west, ring[i]);
        east = Math.max(east, ring[i]);
        const shifted = ring[i] < 0 ? ring[i] + turn : ring[i];
        shiftedWest = Math.min(shiftedWest, shifted);
        shiftedEast = Math.max(shiftedEast, shifted);
        south = Math.min(south, ring[i + 1]);
        north = Math.max(north, ring[i + 1]);
      }
    }
  }
  // The box then runs from a western edge below 180 to an eastern edge above -180.
  if (shiftedEast - shiftedWest < east - west) [west, east] = [shiftedWest, shiftedEast - turn];
  return { west: west / 1e5, east: east / 1e5, south: south / 1e5, north: north / 1e5 };
}

export const regionKey = (region: Region) => "R:" + region.country + ":" + region.parent;
export const cityKey = (p: WorldArea) => "CITY:" + [p.country, p.lat, p.lng].join(":");

// A city search represents a labelled 3 km zone, clipped to its administrative area.
// Use a centre and up to four further anchors for multi-round city games.
export function cityZone(p: WorldArea) {
  function offset(angle: number, km: number) {
    const degrees = km / earthRadius * 180 / Math.PI;
    return {
      lat: p.lat + degrees * Math.cos(angle),
      lng: p.lng + degrees * Math.sin(angle) / Math.cos(p.lat * Math.PI / 180),
    };
  }
  const boundary = [Array.from({ length: 64 }, (_, i) => {
    const point = offset(i * Math.PI / 32, 3);
    return [Math.round(point.lng * 1e5), Math.round(point.lat * 1e5)];
  }).flat()];
  return { boundary, anchors: [p, ...Array.from({ length: 4 }, (_, i) => offset(i * Math.PI / 2, 1.8))] };
}

export function selectedRegion(region: Region, keys: Set<string>) {
  if (keys.has("C:" + region.country)) return region.country;
  if (region.parent && keys.has(regionKey(region))) return regionKey(region);
  if (keys.has(region.id)) return region.id;
}

// Not every region has a city or a remote road. Per level, the settings to
// draw from in order of preference: each next step only serves when the last is empty.
const settings: Record<Exclude<Difficulty, "mixed">, WorldArea["kind"][][]> = {
  easy: [["city"], ["town", "edge"], ["road"]],
  hard: [["road"], ["edge", "town"], ["city"]],
};
function regionKinds(data: Catalogue, keys: Set<string>, level: Difficulty) {
  const chosen = new Map<string, Set<WorldArea["kind"]>>();
  if (level === "mixed") return chosen;
  for (const region of data.regions) {
    const whole = selectedRegion(region, keys);
    if (!whole) continue;
    if (!chosen.has(whole)) chosen.set(whole, new Set());
    const present = chosen.get(whole)!;
    for (const id of region.ids) present.add(data.worldAreas[id].kind);
    if (region.rural) present.add("road");
    if (region.segments > region.rural) present.add("edge");
  }
  for (const [key, present] of chosen)
    chosen.set(key, new Set(settings[level].find(kinds => kinds.some(kind => present.has(kind)))));
  return chosen;
}

export function selectAreas(data: Catalogue, keys: Set<string>, level: Difficulty) {
  const domestic = selectDutch(data.neighbourhoods, keys, level);
  if (!keys.size) return domestic;
  const result = new Map(domestic.map(p => [p.code, keys.has("C:NL") ? { ...p, group: "NL" } : p]));
  const byCode = new Map(data.neighbourhoods.map(p => [p.code, p]));
  for (const town of data.localities) {
    if (keys.has("C:NL") || !keys.has(town.id) || keys.has("P:" + town.province) || keys.has("M:" + town.municipality)) continue;
    const density = town.density ?? -1;
    const anchors = town.codes.length ? town.codes.map(code => byCode.get(code)!) : [{
      code: town.id, title: town.name, municipality: town.municipality, neighbourhood: town.name,
      province: town.province, country: "Nederland", density, lat: town.lat, lng: town.lng,
      boundary: town.boundary, clue: descriptions[settlement(density)],
    }];
    for (const area of anchors) {
      if (!result.has(area.code) && matchesDensity(area.density, level)) {
        result.set(area.code, { ...area, constraint: town.boundary, group: town.id,
          title: town.name === area.neighbourhood ? area.title : area.neighbourhood + " · " + town.name });
      }
    }
  }
  const kinds = regionKinds(data, keys, level);
  for (const region of data.regions) {
    const whole = selectedRegion(region, keys);
    const drawn = whole ? kinds.get(whole) : undefined;
    if (whole) {
      // Mixed draws from every segment, the other levels from one setting.
      const rural = drawn?.has("road") ? true : drawn?.has("edge") ? false : undefined;
      const count = !drawn ? region.segments : rural === undefined ? 0 : rural ? region.rural : region.segments - region.rural;
      if (count) {
        const code = "roads:" + region.id;
        const title = region.names[0];
        // A region stands in for its roads until the round draws it.
        const foreign: WorldArea = { id: -1, title, country: region.country, continent: region.continent,
          lat: 0, lng: 0, kind: "road", clue: "weg" };
        result.set(code, { ...foreign, code, foreign, province: title, regionNames: region.names, group: whole,
          roadGroup: { id: region.id, rural, count },
          municipality: title, neighbourhood: title, density: -1, boundary: region.boundary });
      }
    }
    for (const id of region.ids) {
      const area = data.worldAreas[id];
      if (!whole && !keys.has(cityKey(area))) continue;
      if (drawn ? !drawn.has(area.kind) : level !== "mixed" && area.kind !== (level === "easy" ? "city" : "road")) continue;
      const zone = whole ? undefined : cityZone(area);
      const group = whole ?? cityKey(area);
      for (const [i, point] of (zone?.anchors ?? [area]).entries()) {
        const code = "W:" + id + ":" + i;
        const candidate: ListArea = {
          code, country: area.country, province: region.names[0], regionNames: region.names, group,
          title: area.title, municipality: area.title, neighbourhood: area.title,
          lat: point.lat, lng: point.lng, clue: area.clue, density: -1, foreign: area,
          boundary: region.boundary, constraint: zone?.boundary,
        };
        if (region.anchors ? whole || region.anchors[id]?.includes(i) : insideArea(candidate, point)) result.set(code, candidate);
      }
    }
  }
  return [...result.values()];
}

export function sampleRoad(candidate: ListArea, roads: Road[], used: Set<string>, random = Math.random) {
  const group = candidate.roadGroup!;
  // Draw a uniform eligible segment without creating a filtered array.
  let start = Math.floor(random() * group.count);
  const eligible = (road: Road) => group.rural === undefined || !!road[4] === group.rural;
  if (group.rural !== undefined) {
    let rank = start;
    start = roads.findIndex(road => eligible(road) && rank-- === 0);
    if (start < 0) throw Error("Road counts do not match index");
  }
  let fallback: ListArea | undefined;
  for (let i = 0; i < roads.length; i++) {
    const road = roads[(start + i) % roads.length];
    const [x, y, , , rural] = road;
    if (!eligible(road)) continue;
    const segment = "road:" + x + ":" + y;
    const code = candidate.code + "|" + segment;
    const foreign: WorldArea = { ...candidate.foreign!, lat: y / 1e5, lng: x / 1e5, kind: rural ? "road" : "edge" };
    const area = { ...candidate, ...foreign, foreign, road, code };
    if (!used.has(code) && !used.has(segment)) return area;
    fallback ??= area;
  }
  if (!fallback) throw Error("No matching road in pack");
  return fallback;
}
