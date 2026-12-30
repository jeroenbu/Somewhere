// Rebuild offline locality and administrative boundaries, without any Google calls.
import { readFile, writeFile } from "node:fs/promises";
import { gzipSync, gunzipSync } from "node:zlib";
import { dutchAreas, worldAreas } from "../src/game/locations.ts";
import { insideArea } from "../src/game/game.ts";
import { interiorPoint, outline } from "./neighbourhood.mjs";
import { distinctNames } from "./region-names.mjs";

async function read(url) {
  const response = await fetch(url);
  if (!response.ok) throw Error(response.status + " " + url);
  return response.json();
}
async function save(name, rows) {
  console.log(name, rows.length);
  await writeFile(new URL("../data/" + name, import.meta.url), gzipSync(JSON.stringify(rows), { level: 9 }));
}
async function localities() {
  let url = "https://api.pdok.nl/kadaster/bag/ogc/v2/collections/woonplaats/items?f=json&limit=1000";
  const areas = dutchAreas(JSON.parse(await readFile(new URL("../data/netherlands.json", import.meta.url))),
    JSON.parse(gunzipSync(await readFile(new URL("../data/nl-boundaries.bin", import.meta.url)))));
  const places = [];
  while (url) {
    const page = await read(url);
    for (const { properties: p, geometry } of page.features) {
      if (p.status !== "Woonplaats aangewezen") continue;
      const boundary = geometry.coordinates.flat().map(outline).filter(r => r.length >= 6);
      const [lng, lat] = interiorPoint(geometry.coordinates);
      if (!insideArea({ boundary }, { lat, lng })) throw Error(p.woonplaats);
      const local = areas.filter(a => a.code.slice(2, 6) === p.bronhouder_identificatie);
      const codes = local.filter(area => insideArea({ boundary }, area)).map(a => a.code);
      const density = codes.length ? undefined : local.find(a => insideArea(a, { lat, lng }))?.density ?? -1;
      places.push({ codes, density, id: "BAG:" + p.identificatie, name: p.woonplaats, municipality: p.bronhouder_naam,
        province: p.provincie_naam === "Fryslân" ? "Friesland" : p.provincie_naam,
        lat, lng, boundary });
    }
    url = page.links.find(l => l.rel === "next")?.href;
  }
  if (places.length < 2400 || places.length !== new Set(places.map(p => p.id)).size) throw Error("Incomplete BAG data");
  console.log("Localities without neighbourhood anchors", places.filter(p => !p.codes.length).length);
  await save("localities.bin", places);
}
async function regions() {
  const url = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_admin_1_states_provinces.geojson";
  const data = await read(url);
  const regions = [], sources = [];
  const continents = new Map(worldAreas.map(p => [p.country, p.continent]));
  const remaining = new Set(worldAreas.filter(p => p.country !== "NL"));
  for (const { properties: p, geometry } of data.features) {
    const country = p.iso_a2;
    const candidates = [...remaining].filter(q => q.country === country);
    if (country === "NL" || !continents.has(country)) continue;
    const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
    const boundary = polygons.flat().map(outline).filter(r => r.length >= 6);
    const ids = [];
    for (const area of candidates) {
      if (!insideArea({ boundary }, area)) continue;
      ids.push(area.id);
      remaining.delete(area);
    }
    if (!boundary.length) continue;
    sources.push({ code: p.adm1_code, country, type: p.type_en,
      names: [p.name, p.name_nl, p.name_en, p.name_de, p.name_fr] });
    const parent = ["FR", "IT", "BE"].includes(country) ? p.region : null;
    regions.push({ id: "NE:" + p.adm1_code, country, continent: continents.get(country), names: [], parent, ids, boundary });
  }
  distinctNames(sources).forEach((names, i) => { regions[i].names = names; });
  if (regions.length < 500 || regions.length !== new Set(regions.map(p => p.id)).size) throw Error("Incomplete regions");
  console.log("Unmatched anchors", remaining.size);
  await save("regions.bin", regions);
}
if (process.argv.includes("--regions-only")) await regions();
else await Promise.all([localities(), regions()]);
