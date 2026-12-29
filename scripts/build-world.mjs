// Rebuild the offline World catalogue. This script never calls Google.
import { writeFile } from "node:fs/promises";
import { geoContains } from "d3-geo";
import { distance } from "../src/game/game.ts";

const regions = {
  Europe: "AT BE BG CH CZ DE DK EE ES FI FR GB GR HR HU IE IS IT LT LV NL NO PL PT RO RS SE SI SK",
  Asia: "ID IN JP MY PH SG TH TW",
  Africa: "BW GH KE LS NG SN ZA SZ",
  NorthAmerica: "CA GT MX PA US",
  SouthAmerica: "AR BR CL CO PE UY",
  Oceania: "AU NZ",
};
const region = new Map(Object.entries(regions).flatMap(([name, list]) =>
  list.split(" ").map(code => [code, name])));
async function dataset(name) {
  const url = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_";
  const response = await fetch(url + name + ".geojson");
  if (!response.ok) throw Error(name + " " + response.status);
  return (await response.json()).features;
}
const [countries, settlements, roads] = await Promise.all([
  dataset("50m_admin_0_countries"), dataset("10m_populated_places"), dataset("10m_roads"),
]);
const borders = new Map([...region.keys()].map(code => [code, {
  type: "FeatureCollection", features: countries.filter(f => f.properties.ISO_A2_EH === code),
}]));
const rows = [];
const anchors = [];
function add({ country, name, lat, lng }, type) {
  rows.push([region.get(country), country, name, +lat.toFixed(4), +lng.toFixed(4), type]);
}
for (const { properties: p } of settlements) {
  const country = p.ISO_A2;
  if (!region.has(country) || p.POP_MAX < 1000 || p.FEATURECLA === "Historic place") continue;
  const point = { country, name: p.NAME_EN || p.NAME, lat: p.LATITUDE, lng: p.LONGITUDE };
  if (!geoContains(borders.get(country), [point.lng, point.lat])) continue;
  anchors.push(point);
  add(point, p.POP_MAX >= 150000 || p.ADM0CAP ? "city" : "town");
}

// Keep one road vertex per half-degree cell, close enough to name a reference town.
// These generalised lines are search hints, not a guarantee of street imagery.
const cells = new Set();
for (const { properties: p, geometry } of roads) {
  if (geometry.type !== "LineString" || /Ferry|Track/.test(p.type)) continue;
  const line = geometry.coordinates;
  const [lng, lat] = line[Math.floor(line.length / 2)];
  const cell = Math.floor(lat * 2) + "," + Math.floor(lng * 2);
  if (cells.has(cell)) continue;
  let nearby;
  let km = 45;
  for (const point of anchors) {
    if (Math.abs(point.lat - lat) > 0.5 || Math.abs(point.lng - lng) > 1.5) continue;
    const d = distance(point, { lat, lng });
    if (d < km) { km = d; nearby = point; }
  }
  if (!nearby || km < 3 || !geoContains(borders.get(nearby.country), [lng, lat])) continue;
  cells.add(cell);
  add({ ...nearby, lat, lng }, km < 10 ? "edge" : "road");
}
if (rows.length < 3000 || new Set(rows.map(r => r[1])).size !== region.size) throw Error("Incomplete World catalogue");
const catalogue = [];
for (const [country, continent] of region) {
  for (const kind of ["city", "town", "edge", "road"]) {
    const points = rows.filter(r => r[1] === country && r[5] === kind).map(r => r.slice(2, 5));
    if (points.length) catalogue.push({ continent, country, kind, points });
  }
}
await writeFile(new URL("../data/world.json", import.meta.url), "[\n" + catalogue.map(group =>
  JSON.stringify(group).replaceAll("],[", "],\n[")).join(",\n") + "\n]\n");
console.log(rows.length, "areas in", new Set(rows.map(r => r[1])).size, "countries");
for (const name of Object.keys(regions)) {
  const places = rows.filter(r => r[0] === name);
  console.log(name, ["city", "town", "edge", "road"].map(kind => places.filter(r => r[5] === kind).length));
}
