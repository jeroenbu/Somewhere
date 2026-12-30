// Match short road segments to simplified regional boundaries for local draws.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { gzipSync, gunzipSync } from "node:zlib";
import { distance, insideArea, listBounds } from "../src/game/game.ts";
import { dutchAreas, worldAreas } from "../src/game/locations.ts";

// A region across the date line, such as Alaska, has its west above its east.
function bounds(region) {
  const box = listBounds([region]);
  return box.west > box.east ? { ...box, west: -180, east: 180 } : box;
}
const regions = JSON.parse(gunzipSync(await readFile(new URL("../data/regions.bin", import.meta.url))));
const countries = [...new Set(regions.map(r => r.country))].sort();
const byCountry = new Map(countries.map(code => [code,
  regions.filter(r => r.country === code).map(r => ({ ...r, ...bounds(r) }))]));
const dutch = dutchAreas(JSON.parse(await readFile(new URL("../data/netherlands.json", import.meta.url))),
  JSON.parse(gunzipSync(await readFile(new URL("../data/nl-boundaries.bin", import.meta.url)))));
byCountry.set("NL", dutch.map(p => ({ id: p.code, boundary: p.boundary, ...bounds(p) })));

// Limit polygon checks to regions crossing the same half-degree tile.
const grid = new Map();
for (const r of [...byCountry.values()].flat()) {
  for (let x = Math.floor(r.west * 2); x <= Math.floor(r.east * 2); x++) {
    for (let y = Math.floor(r.south * 2); y <= Math.floor(r.north * 2); y++) {
      const key = x + "," + y;
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(r);
    }
  }
}
const settlements = new Map();
for (const p of worldAreas) {
  if (!["city", "town"].includes(p.kind)) continue;
  for (let row = Math.floor(p.lat - 0.1); row <= Math.floor(p.lat + 0.1); row++) {
    if (!settlements.has(row)) settlements.set(row, []);
    settlements.get(row).push(p);
  }
}
const url = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_roads.geojson";
const response = await fetch(url);
if (!response.ok) throw Error(response.statusText);
const roads = {};
const cells = new Set();
for (const { properties, geometry } of (await response.json()).features) {
  if (geometry.type !== "LineString" || /Ferry|Track/.test(properties.type)) continue;
  const line = geometry.coordinates;
  for (let i = 1; i < line.length; i++) {
    const [x, y] = line[i - 1], [u, v] = line[i];
    const parts = Math.ceil(distance({ lng: x, lat: y }, { lng: u, lat: v }) / 2);
    for (let j = 0; j < parts; j++) {
      const dx = (u - x) / parts, dy = (v - y) / parts;
      const lng = x + (j + 0.5) * dx, lat = y + (j + 0.5) * dy;
      const cell = Math.floor(lat * 60) + "," + Math.floor(lng * 40);
      if (cells.has(cell)) continue;
      const candidates = grid.get(Math.floor(lng * 2) + "," + Math.floor(lat * 2));
      const region = candidates?.find(r => lat >= r.south && lat <= r.north && lng >= r.west && lng <= r.east
        && insideArea(r, { lat, lng }));
      if (!region) continue;
      const rural = !settlements.get(Math.floor(lat))?.some(p => Math.abs(p.lat - lat) < 0.1 && distance(p, { lat, lng }) < 10);
      const segment = [lng, lat, dx, dy].map(n => Math.round(n * 1e5));
      if (!insideArea(region, { lng: segment[0] / 1e5, lat: segment[1] / 1e5 })) continue;
      (roads[region.id] ??= []).push([...segment, Number(rural)]);
      cells.add(cell);
    }
  }
}
await mkdir(new URL("../data/roads/", import.meta.url), { recursive: true });
let total = 0;
for (const [country, regions] of byCountry) {
  const count = regions.reduce((n, r) => n + (roads[r.id]?.length ?? 0), 0);
  if (!count) console.log("No road coverage for " + country);
  total += count;
  const pack = Object.fromEntries(regions.filter(r => roads[r.id]).map(r => [r.id, roads[r.id]]));
  const file = country === "NL" ? "roads.bin" : "roads/" + country + ".bin";
  await writeFile(new URL("../data/" + file, import.meta.url), gzipSync(JSON.stringify(pack), { level: 9 }));
}
for (const region of regions) {
  const segments = roads[region.id] ?? [];
  region.segments = segments.length;
  region.rural = segments.filter(segment => segment[4]).length;
}
console.log(total, "segments in", byCountry.size, "countries");
console.log(regions.filter(r => r.ids.length || r.segments).length, "playable subdivisions");
await writeFile(new URL("../data/regions.bin", import.meta.url), gzipSync(JSON.stringify(regions), { level: 9 }));
