// Match short road segments to simplified regional boundaries for local draws.
import { readFile, writeFile } from "node:fs/promises";
import { gzipSync, gunzipSync } from "node:zlib";
import { distance, insideArea, listBounds } from "../src/game/game.ts";
import { dutchAreas, worldAreas } from "../src/game/locations.ts";

const countries = ["BE", "FR", "DE", "IT"];
const regions = JSON.parse(gunzipSync(await readFile(new URL("../data/regions.bin", import.meta.url))));
const byCountry = new Map(countries.map(code => [code,
  regions.filter(r => r.country === code).map(r => ({ ...r, ...listBounds([r]) }))]));
const dutch = dutchAreas(JSON.parse(await readFile(new URL("../data/netherlands.json", import.meta.url))),
  JSON.parse(gunzipSync(await readFile(new URL("../data/nl-boundaries.bin", import.meta.url)))));
byCountry.set("NL", dutch.map(p => ({ id: p.code, boundary: p.boundary, ...listBounds([p]) })));

// Limit polygon checks to regions crossing the same tenth-degree tile.
const grid = new Map();
for (const r of [...byCountry.values()].flat()) {
  for (let x = Math.floor(r.west * 10); x <= Math.floor(r.east * 10); x++) {
    for (let y = Math.floor(r.south * 10); y <= Math.floor(r.north * 10); y++) {
      const key = x + "," + y;
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(r);
    }
  }
}
const towns = worldAreas.filter(p => byCountry.has(p.country) && ["city", "town"].includes(p.kind));
const url = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_roads.geojson";
const response = await fetch(url);
if (!response.ok) throw Error(response.statusText);
const roads = {};
const cells = new Set();
for (const { properties, geometry } of (await response.json()).features) {
  if (geometry.type !== "LineString" || /Ferry|Track/.test(properties.type)) continue;
  const line = geometry.coordinates;
  if (!line.some(([x, y]) => x >= -6 && x <= 20 && y >= 35 && y <= 56)) continue;
  for (let i = 1; i < line.length; i++) {
    const [x, y] = line[i - 1], [u, v] = line[i];
    const parts = Math.ceil(distance({ lng: x, lat: y }, { lng: u, lat: v }) / 2);
    for (let j = 0; j < parts; j++) {
      const dx = (u - x) / parts, dy = (v - y) / parts;
      const lng = x + (j + 0.5) * dx, lat = y + (j + 0.5) * dy;
      const cell = Math.floor(lat * 60) + "," + Math.floor(lng * 40);
      if (cells.has(cell)) continue;
      const candidates = grid.get(Math.floor(lng * 10) + "," + Math.floor(lat * 10));
      const region = candidates?.find(r => lat >= r.south && lat <= r.north && lng >= r.west && lng <= r.east
        && insideArea(r, { lat, lng }));
      if (!region) continue;
      const rural = !towns.some(p => Math.abs(p.lat - lat) < 0.1 && distance(p, { lat, lng }) < 10);
      const segment = [lng, lat, dx, dy].map(n => Math.round(n * 1e5));
      if (!insideArea(region, { lng: segment[0] / 1e5, lat: segment[1] / 1e5 })) continue;
      (roads[region.id] ??= []).push([...segment, Number(rural)]);
      cells.add(cell);
    }
  }
}
for (const [country, regions] of byCountry) {
  const count = regions.reduce((n, r) => n + (roads[r.id]?.length ?? 0), 0);
  if (!count) throw Error("No road coverage for " + country);
  console.log(country, count);
}
console.log("Tuscany", regions.filter(r => r.parent === "Toscana").reduce((n,r) => n + (roads[r.id]?.length ?? 0), 0));
await writeFile(new URL("../data/roads.bin", import.meta.url), gzipSync(JSON.stringify(roads), { level: 9 }));
