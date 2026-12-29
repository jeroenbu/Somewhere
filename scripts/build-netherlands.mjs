// Rebuild the Dutch catalogue from public PDOK data. No Google requests.
import { writeFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { interiorPoint, outline } from "./neighbourhood.mjs";

async function* pages(collection) {
  let url = "https://api.pdok.nl/" + collection + "/items?limit=1000&f=json";
  while (url) {
    const response = await fetch(url);
    if (!response.ok) throw Error(response.status + " " + url);
    const page = await response.json();
    yield page.features;
    url = page.links.find(link => link.rel === "next")?.href;
  }
}

const provinces = new Map();
for await (const features of pages("kadaster/brk-bestuurlijke-gebieden/ogc/v1/collections/gemeentegebied")) {
  for (const { properties: p } of features)
    provinces.set(p.identificatie, p.ligt_in_provincie_naam);
}
console.log(provinces.size, "municipalities", [...new Set(provinces.values())]);
const boundaries = {};
const groups = new Map();
const missing = new Set();
let count = 0;
for await (const features of pages("cbs/wijken-en-buurten-2024/ogc/v1/collections/buurten")) {
  for (const { properties: p, geometry } of features) {
    if (p.water !== "NEE" || p.oppervlakte_land_in_ha <= 0) continue;
    const code = p.gemeentecode;
    const province = provinces.get(code);
    if (!province) { missing.add(code); continue; }
    const [lng, lat] = interiorPoint(geometry.coordinates);
    boundaries[p.buurtcode] = geometry.coordinates.flat().map(outline).filter(r => r.length >= 6);
    const density = p.omgevingsadressendichtheid;
    const group = groups.get(code) ?? { province, name: p.gemeentenaam, areas: [] };
    group.areas.push([p.buurtcode, p.buurtnaam, +lat.toFixed(5), +lng.toFixed(5), density]);
    groups.set(code, group);
    count++;
  }
  console.log(count, "areas", groups.size, "municipalities", [...missing]);
}
if (missing.size || groups.size < 340 || count < 13000) throw Error("Incomplete Dutch catalogue");
const rows = [...groups.values()].sort((a,b) => a.name.localeCompare(b.name, "nl"));
for (const row of rows) row.areas.sort((a,b) => a[0].localeCompare(b[0]));
await writeFile(new URL("../data/netherlands.json", import.meta.url),
  "[\n" + rows.map(row => JSON.stringify(row).replaceAll("],[", "],\n[")).join(",\n") + "\n]\n");
await writeFile(new URL("../data/nl-boundaries.bin", import.meta.url), gzipSync(JSON.stringify(boundaries), { level: 9 }));
