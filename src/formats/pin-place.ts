import { insideArea, listBounds, mainland, type Point } from "../game/game.ts";
import { countryAt } from "../learning/countries.ts";
import { loadNetherlands, loadRegions, worldAreas, type ListArea, type Region } from "../game/locations.ts";
import { choiceBounds } from "../map-choice/choice.ts";

// What lies under a pin, for the stages of the zoom challenge.
export type PinPlace = { continent?: string; country?: string; region?: string; regionNames?: string[] };

// Countries outside the game still have a continent when a pin lands there.
const elsewhere = {
  Europe: "AD AL AX BA BY CY FO GG GI IM JE LI LU MC MD ME MK MT RU SM UA VA",
  Asia: "AE AF AM AZ BD BH BN BT CN GE HK IL IO IQ IR JO KG KH KP KR KW KZ LA LB LK MM MN MO MV NP OM PK PS QA SA SY TJ TL TM TR UZ VN YE",
  Africa: "AO BF BI BJ CD CF CG CI CM CV DJ DZ EG EH ER ET GA GM GN GQ GW KM LR LY MA MG ML MR MU MW MZ NA NE RW SC SD SH SL SO SS ST TD TG TN TZ UG ZM ZW",
  NorthAmerica: "AG AI AW BB BL BM BS BZ CR CU CW DM DO GD GL HN HT JM KN KY LC MF MS NI PM PR SV SX TC TT VC VG VI",
  SouthAmerica: "BO EC FK GF GY PY SR VE",
  Oceania: "AS CK FJ FM GU KI MH MP NC NF NR NU PF PG PN PW SB TO TV VU WF WS",
};
const continents = new Map(Object.entries(elsewhere).flatMap(([continent, codes]) => codes.split(" ").map(code => [code, continent])));
for (const area of worldAreas) continents.set(area.country, area.continent);

export type Outlines = { regions: Region[]; dutch: ListArea[] };
let outlines: Outlines | undefined;
// The same outlines that decide where a round may start. Without them, for example offline,
// a pin still finds its country on the coarse map.
export async function loadOutlines() {
  const [regions, dutch] = await Promise.all([loadRegions(), loadNetherlands()]);
  outlines = { regions, dutch };
}
export const hasOutlines = () => !!outlines;

// Outlines are simplified, so a pin on the coast can fall just outside its region.
function nearest<T extends { boundary: number[][] }>(areas: T[], point: Point) {
  const near = .3, wide = Math.cos(point.lat * Math.PI / 180);
  let best: T | undefined, least = near * near;
  for (const area of areas) for (const ring of area.boundary) for (let i = 0; i < ring.length; i += 2) {
    const gap = ((ring[i] / 1e5 - point.lng) * wide) ** 2 + (ring[i + 1] / 1e5 - point.lat) ** 2;
    if (gap < least) { least = gap; best = area; }
  }
  return best;
}

// The maps leave a few places without a country, such as Kosovo and the centre of Istanbul.
// Their surroundings still tell the continent.
function continentNear({ lat, lng }: Point) {
  for (const gap of [.15, .3, .6]) for (const [dy, dx] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    const country = countryAt({ lat: lat + dy * gap, lng: lng + dx * gap });
    if (country) return continents.get(country);
  }
}

// Simplified outlines overlap along a border. There the expected place wins, so a pin on
// the right spot is never wrong. Otherwise the Dutch outlines go first: they have more detail.
export function placeOf(point: Point, expected: PinPlace = {}): PinPlace {
  const regions = outlines?.regions.filter(area => insideArea(area, point)) ?? [];
  const near = point.lat > 50.7 && point.lat < 53.7 && point.lng > 3.2 && point.lng < 7.3;
  const dutchAreas = near ? outlines?.dutch.filter(area => insideArea(area, point)) ?? [] : [];
  const local = regions.filter(area => area.country === expected.country);
  let region: Region | undefined = local.find(area => area.names.includes(expected.region!)) ?? local[0];
  let dutch = region ? undefined : dutchAreas.find(area => area.province === expected.region) ?? dutchAreas[0];
  if (!dutch && (!expected.country || !regions[0] || countryAt(point) !== expected.country)) region ??= regions[0];
  const country = region?.country ?? (dutch ? "NL" : countryAt(point));
  if (!country) return { continent: continentNear(point) };
  if (!region && !dutch && outlines) {
    if (country === "NL") dutch = nearest(outlines.dutch, point);
    else region = nearest(outlines.regions.filter(area => area.country === country), point);
  }
  return { country, region: region?.names[0] ?? dutch?.province, regionNames: region?.names,
    // Most of Russia lies beyond the Urals.
    continent: country === "RU" && (point.lng > 60 || point.lng < 0) ? "Asia" : continents.get(country) };
}

// The part of the map to look at once a stage is known.
export function stageBounds(level: "continent" | "country" | "region", { continent, country, region }: PinPlace) {
  if (level === "continent") return choiceBounds("K:" + continent);
  const areas = outlines?.regions.filter(area => area.country === country && (level === "country" || area.names[0] === region))
    .map(area => ({ boundary: mainland(area.boundary) })) ?? [];
  const dutch = country === "NL" && level === "region" ? outlines?.dutch.filter(area => area.province === region) ?? [] : [];
  return (level === "country" ? choiceBounds("C:" + country) : undefined)
    ?? (areas.length || dutch.length ? listBounds([...areas, ...dutch]) : undefined);
}
