import { geoBounds, geoContains, geoEquirectangular, geoMercator, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import type { Feature, Geometry } from "geojson";
import type { Topology, GeometryCollection } from "topojson-specification";
import atlas from "world-atlas/countries-110m.json" with { type: "json" };
import { distance, type Point } from "../game/game.ts";
import { worldAreas } from "../game/locations.ts";

// Both world-atlas scales use numeric ISO 3166-1 codes. Skip unnumbered features.
export const isoByNumeric: Record<string, string> = {
  "016": "AS", "020": "AD", "028": "AG", "048": "BH", "052": "BB", "060": "BM", "086": "IO", "092": "VG",
  "132": "CV", "136": "KY", "174": "KM", "184": "CK", "212": "DM", "234": "FO", "239": "GS", "248": "AX",
  "258": "PF", "296": "KI", "308": "GD", "316": "GU", "334": "HM", "336": "VA", "344": "HK", "438": "LI",
  "446": "MO", "462": "MV", "470": "MT", "480": "MU", "492": "MC", "500": "MS", "520": "NR", "531": "CW",
  "533": "AW", "534": "SX", "570": "NU", "574": "NF", "580": "MP", "583": "FM", "584": "MH", "585": "PW",
  "612": "PN", "652": "BL", "654": "SH", "659": "KN", "660": "AI", "662": "LC", "663": "MF", "666": "PM",
  "670": "VC", "674": "SM", "678": "ST", "690": "SC", "702": "SG", "776": "TO", "796": "TC", "831": "GG",
  "832": "JE", "833": "IM", "850": "VI", "876": "WF", "882": "WS",
  "004": "AF", "008": "AL", "010": "AQ", "012": "DZ", "024": "AO", "031": "AZ", "032": "AR", "036": "AU",
  "040": "AT", "044": "BS", "050": "BD", "051": "AM", "056": "BE", "064": "BT", "068": "BO", "070": "BA",
  "072": "BW", "076": "BR", "084": "BZ", "090": "SB", "096": "BN", "100": "BG", "104": "MM", "108": "BI",
  "112": "BY", "116": "KH", "120": "CM", "124": "CA", "140": "CF", "144": "LK", "148": "TD", "152": "CL",
  "156": "CN", "158": "TW", "170": "CO", "178": "CG", "180": "CD", "188": "CR", "191": "HR", "192": "CU",
  "196": "CY", "203": "CZ", "204": "BJ", "208": "DK", "214": "DO", "218": "EC", "222": "SV", "226": "GQ",
  "231": "ET", "232": "ER", "233": "EE", "238": "FK", "242": "FJ", "246": "FI", "250": "FR", "260": "TF",
  "262": "DJ", "266": "GA", "268": "GE", "270": "GM", "275": "PS", "276": "DE", "288": "GH", "300": "GR",
  "304": "GL", "320": "GT", "324": "GN", "624": "GW", "328": "GY", "332": "HT", "340": "HN", "348": "HU", "352": "IS",
  "356": "IN", "360": "ID", "364": "IR", "368": "IQ", "372": "IE", "376": "IL", "380": "IT", "384": "CI",
  "388": "JM", "392": "JP", "398": "KZ", "400": "JO", "404": "KE", "408": "KP", "410": "KR", "414": "KW",
  "417": "KG", "418": "LA", "422": "LB", "426": "LS", "428": "LV", "430": "LR", "434": "LY", "440": "LT",
  "442": "LU", "450": "MG", "454": "MW", "458": "MY", "466": "ML", "478": "MR", "484": "MX", "496": "MN",
  "498": "MD", "499": "ME", "504": "MA", "508": "MZ", "512": "OM", "516": "NA", "524": "NP", "528": "NL",
  "540": "NC", "554": "NZ", "558": "NI", "562": "NE", "566": "NG", "578": "NO", "586": "PK", "591": "PA",
  "598": "PG", "600": "PY", "604": "PE", "608": "PH", "616": "PL", "620": "PT", "626": "TL", "630": "PR",
  "634": "QA", "642": "RO", "643": "RU", "646": "RW", "682": "SA", "686": "SN", "688": "RS", "694": "SL",
  "703": "SK", "704": "VN", "705": "SI", "706": "SO", "710": "ZA", "716": "ZW", "724": "ES", "728": "SS",
  "729": "SD", "732": "EH", "740": "SR", "748": "SZ", "752": "SE", "756": "CH", "760": "SY", "762": "TJ",
  "764": "TH", "768": "TG", "780": "TT", "784": "AE", "788": "TN", "792": "TR", "795": "TM", "800": "UG",
  "804": "UA", "807": "MK", "818": "EG", "826": "GB", "834": "TZ", "840": "US", "854": "BF", "858": "UY",
  "860": "UZ", "862": "VE", "887": "YE", "894": "ZM", "548": "VU",
};

export type Shape = { code: string; feature: Feature<Geometry>; bounds: [[number, number], [number, number]] };

type CountryData = Topology<{ countries: GeometryCollection }>;
const topology = atlas as unknown as CountryData;
let shapes: Shape[] | undefined;

function readShapes(data: CountryData): Shape[] {
  const countries = new Map<string, Feature<Geometry>>();
  for (const item of feature(data, data.objects.countries).features) {
    const code = isoByNumeric[String(item.id).padStart(3, "0")];
    if (!code) continue;
    // Australia and its outlying islands have separate features with the same code.
    const existing = countries.get(code);
    if (existing) {
      existing.geometry = { type: "GeometryCollection", geometries: [existing.geometry, item.geometry] };
    } else countries.set(code, item);
  }
  return Array.from(countries, ([code, feature]) => ({ code, feature, bounds: geoBounds(feature) as Shape["bounds"] }));
}

export function countryShapes(): Shape[] {
  return shapes ??= readShapes(topology);
}

let detailed = false;
export function useDetailedAtlas(data: CountryData) {
  const next = readShapes(data);
  if (!next.some(shape => shape.code === "SG") || next.length <= topology.objects.countries.geometries.length)
    throw new Error("Incomplete country atlas");
  shapes = next;
  detailed = true;
  outlines.clear();
  cache.clear();
}

// The coarse map folds the smallest states in the catalogue into a neighbour, so a box takes precedence.
const microStates = [{ code: "SG", south: 1.16, north: 1.47, west: 103.6, east: 104.05 }];
// Coarse coastlines can leave a coastal guess just outside every polygon.
const coastalTolerance = 25;
const cache = new Map<string, string | undefined>();

function inside([[west, south], [east, north]]: Shape["bounds"], lng: number, lat: number) {
  if (lat < south || lat > north) return false;
  return west <= east ? lng >= west && lng <= east : lng >= west || lng <= east;
}

export function validPoint(point: unknown): point is Point {
  const p = point as Point | undefined;
  return !!p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
}

// ISO 3166-1 alpha-2 code of the country containing the point, or undefined at sea.
export function countryAt(point: Point): string | undefined {
  if (!validPoint(point)) return undefined;
  const key = point.lat + "," + point.lng;
  if (cache.has(key)) return cache.get(key);
  let found = detailed ? undefined : microStates.find(box =>
    point.lat >= box.south && point.lat <= box.north && point.lng >= box.west && point.lng <= box.east)?.code;
  found ??= countryShapes().find(shape =>
    inside(shape.bounds, point.lng, point.lat) && geoContains(shape.feature, [point.lng, point.lat]))?.code;
  if (!found) {
    let nearest = coastalTolerance;
    for (const area of worldAreas) {
      const km = distance(area, point);
      if (km < nearest) { nearest = km; found = area.country; }
    }
  }
  if (cache.size >= 10000) cache.clear();
  cache.set(key, found);
  return found;
}

// Same frame as the practice map, kept here so the learning maps stay in step with each other.
export const projection = geoEquirectangular().scale(360 / Math.PI).translate([360, 180]);
const outlines = new Map<string, string>();

export function countryPath(code: string): string | undefined {
  if (!outlines.size) {
    const path = geoPath(projection);
    for (const shape of countryShapes()) outlines.set(shape.code, path(shape.feature) ?? "");
  }
  return outlines.get(code) || undefined;
}

// Territories far from the mainland make poor silhouettes, so these use their largest polygon only.
const mainlandOnly = new Set(["FR", "US", "NO"]);

export function silhouette(code: string, width = 300, height = 220): string | undefined {
  const shape = countryShapes().find(item => item.code === code);
  if (!shape) return undefined;
  let geometry = shape.feature.geometry;
  if (geometry.type === "MultiPolygon" && mainlandOnly.has(code)) {
    const area = (ring: number[][]) => {
      let total = 0;
      for (let i = 0; i < ring.length - 1; i++) total += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
      return Math.abs(total);
    };
    const largest = geometry.coordinates.reduce((a, b) => area(b[0]) > area(a[0]) ? b : a);
    geometry = { type: "Polygon", coordinates: largest };
  }
  const part: Feature<Geometry> = { type: "Feature", properties: {}, geometry };
  const fitted = geoMercator().fitExtent([[8, 8], [width - 8, height - 8]], part);
  return geoPath(fitted)(part) ?? undefined;
}
