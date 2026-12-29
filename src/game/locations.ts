import catalogue from "../../data/world.json" with { type: "json" };
import { descriptions, settlement, type Point } from "./game.ts";

export type Place = Point & { title: string; country: string; province?: string; clue: string };
function place(title: string, country: string, lat: number, lng: number, clue: string): Place {
  return { title, country, lat, lng, clue };
}
function dutch(title: string, province: string, lat: number, lng: number, clue: string): Place {
  return { ...place(title, "Nederland", lat, lng, clue), province };
}

const nl: Place[] = [
  dutch("Amsterdam", "Noord-Holland", 52.373, 4.895, "Grachten, smalle gevels en fietsbruggen"),
  dutch("Rotterdam", "Zuid-Holland", 51.921, 4.48, "Moderne hoogbouw rond de Nieuwe Maas"),
  dutch("Utrecht", "Utrecht", 52.09, 5.12, "Werfkelders en lage kades langs de grachten"),
  dutch("Groningen", "Groningen", 53.218, 6.566, "De Martinitoren en fietsen in de binnenstad"),
  dutch("Nijmegen", "Gelderland", 51.847, 5.864, "Hoogteverschillen bij de Waal"),
  dutch("Maastricht", "Limburg", 50.85, 5.69, "Limburgse mergel en de Maas"),
  dutch("Zwolle", "Overijssel", 52.512, 6.09, "De stervormige stadsgracht en de Peperbus"),
  dutch("Eindhoven", "Noord-Brabant", 51.44, 5.48, "Industrieel erfgoed van Philips"),
  dutch("Middelburg", "Zeeland", 51.501, 3.61, "Trappengevels en de abdijtoren Lange Jan"),
  dutch("Den Helder", "Noord-Holland", 52.958, 4.76, "Marinehaven en de Noordzeekust"),
  dutch("Harlingen", "Friesland", 53.174, 5.415, "Waddenhaven en Friese plaatsnamen"),
  dutch("Nunspeet", "Gelderland", 52.388, 5.995, "Dennenbossen aan de rand van de Veluwe"),
  dutch("Valkenburg", "Limburg", 50.864, 5.832, "Lichtgele mergel en steile hellingen"),
  dutch("Urk", "Flevoland", 52.661, 5.601, "Vissershaven en de vuurtoren aan het IJsselmeer"),
  dutch("Dordrecht", "Zuid-Holland", 51.813, 4.69, "Oude binnenhavens tussen de rivieren"),
  dutch("Winterswijk", "Gelderland", 52.007, 6.719, "Het kleinschalige landschap van de Achterhoek"),
];
const eu: Place[] = [
  place("Parijs", "Frankrijk", 48.856, 2.351, "Lichte stenen gevels en zinken daken"),
  place("Rome", "Italië", 41.89, 12.49, "Italiaanse straatnamen en warmgekleurde gevels"),
  place("Lissabon", "Portugal", 38.71, -9.14, "Steile straten en mozaïek van lichte en donkere stenen"),
  place("Stockholm", "Zweden", 59.33, 18.066, "Water tussen de eilanden en Zweedse straatnamen"),
  place("Berlijn", "Duitsland", 52.52, 13.405, "Duitse straatnamen en brede lanen"),
  place("Londen", "Verenigd Koninkrijk", 51.506, -0.127, "Links verkeer en Engelse straatnamen"),
  place("Praag", "Tsjechië", 50.087, 14.42, "Tsjechische opschriften en rode pannendaken"),
  place("Madrid", "Spanje", 40.416, -3.703, "Spaanse straatnamen en pleinen met balkons"),
  place("Tromsø", "Noorwegen", 69.649, 18.956, "Noorse opschriften en bergen rond het fjord"),
  place("Interlaken", "Zwitserland", 46.686, 7.864, "Alpentoppen tussen twee meren"),
  place("Split", "Kroatië", 43.508, 16.44, "Lichte kalksteen aan de Adriatische Zee"),
  place("Galway", "Ierland", 53.27, -9.056, "Ierse en Engelse plaatsnamen"),
  place("Tartu", "Estland", 58.378, 26.729, "Estse opschriften en de rivier Emajõgi"),
  place("Faro", "Portugal", 37.017, -7.935, "Portugese opschriften en witgekalkte huizen"),
  place("Reykjavík", "IJsland", 64.126, -21.817, "IJslandse letters zoals ð en þ en gekleurde gevels"),
  place("Brașov", "Roemenië", 45.642, 25.589, "Roemeense opschriften en beboste Karpaten"),
];
const world: Place[] = [
  place("New York", "Verenigde Staten", 40.75, -73.985, "Genummerde straten en hoge gevels in Manhattan"),
  place("Sydney", "Australië", -33.87, 151.206, "Links verkeer en Engelstalige borden rond de haven"),
  place("Tokio", "Japan", 35.68, 139.76, "Japanse tekens en links verkeer"),
  place("Buenos Aires", "Argentinië", -34.61, -58.38, "Spaanse straatnamen en brede lanen rond het centrum"),
  place("Kaapstad", "Zuid-Afrika", -33.928, 18.42, "De vlakke top van de Tafelberg"),
  place("Toronto", "Canada", 43.65, -79.38, "Tramrails en hoogbouw bij het Ontariomeer"),
  place("Singapore", "Singapore", 1.29, 103.85, "Tropische begroeiing tussen hoogbouw en meertalige borden"),
  place("Mexico-Stad", "Mexico", 19.433, -99.133, "Spaanse opschriften en het grote centrale plein"),
  place("São Paulo", "Brazilië", -23.55, -46.63, "Portugese opschriften en dichte hoogbouw"),
  place("San Francisco", "Verenigde Staten", 37.78, -122.41, "Steile straten aan de baai"),
  place("Queenstown", "Nieuw-Zeeland", -45.031, 168.662, "Bergen rond het Wakatipumeer en links verkeer"),
  place("Alice Springs", "Australië", -23.699, 133.881, "Rode grond en droge begroeiing"),
  place("Banff", "Canada", 51.178, -115.571, "De steile toppen van de Canadese Rockies"),
  place("Ushuaia", "Argentinië", -54.807, -68.303, "Spaanse opschriften tussen besneeuwde bergen en zee"),
  place("Kanazawa", "Japan", 36.562, 136.656, "Japanse tekens en traditionele houten gevels"),
  place("Cusco", "Peru", -13.517, -71.978, "Incamuren en koloniale gebouwen in de Andes"),
  place("Chiang Mai", "Thailand", 18.788, 98.985, "Thais schrift en tempeldaken"),
  place("George", "Zuid-Afrika", -33.962, 22.461, "Links verkeer en de Outeniquabergen"),
];

const places = [...world, ...eu, ...nl];
function journey(...titles: string[]) {
  return titles.map((title) => {
    const target = places.find((p) => p.title === title);
    if (!target) throw Error("Onbekende plek: " + title);
    return target;
  });
}

const clues = {
  city: "stadscentrum", town: "kleinere plaats", edge: "stadsrand", road: "weg buiten de stad",
};
export type WorldArea = Place & { id: number; continent: string; kind: keyof typeof clues };
export const worldAreas: WorldArea[] = [];
for (const group of catalogue) {
  const { continent, country } = group;
  const kind = group.kind as WorldArea["kind"];
  for (const point of group.points) {
    const [title, lat, lng] = point as [string, number, number];
    worldAreas.push({ id: worldAreas.length, continent, country, title, lat, lng, kind, clue: clues[kind] });
  }
}

export const pools: Record<string, Place[]> = {
  Wereld: worldAreas,
  Europa: [...eu, nl[0]],
  "Aan zee": journey("Den Helder", "Harlingen", "Split", "Galway", "Kaapstad", "Sydney", "Faro"),
  "Tussen de bergen": journey("Interlaken", "Banff", "Queenstown", "Cusco", "Brașov", "Tromsø"),
  "Op eilanden": journey("Reykjavík", "Tokio", "Singapore", "Londen", "Galway", "Queenstown", "Kanazawa"),
  "Langs het water": journey("Amsterdam", "Utrecht", "Rotterdam", "Stockholm", "Urk", "Dordrecht", "Lissabon"),
};

export type ListArea = Place & {
  code: string;
  neighbourhood: string;
  // A selected locality or city zone can further restrict a starting area.
  constraint?: number[][];
  group?: string;
  foreign?: WorldArea;
  road?: Road;
  localRoads?: Road[];
  boundary: number[][];
  municipality: string;
  province: string;
  density: number;
};
type Municipality = {
  province: string;
  name: string;
  areas: [string, string, number, number, number][];
};

export function dutchAreas(groups: Municipality[], boundaries: Record<string, number[][]>): ListArea[] {
  return groups.flatMap(group => group.areas.map(([code, name, lat, lng, density]) => ({
    code, neighbourhood: name, boundary: boundaries[code], lat, lng, density, municipality: group.name, country: "Nederland",
    province: group.province === "Fryslân" ? "Friesland" : group.province,
    title: name === group.name ? name : name + " · " + group.name,
    clue: descriptions[settlement(density)],
  })));
}

let national: ListArea[] | undefined;
export async function loadNetherlands() {
  if (!national) {
    const [response, shapes] = await Promise.all([
      fetch(new URL("../../data/netherlands.json", import.meta.url)),
      fetch(new URL("../../data/nl-boundaries.bin", import.meta.url)),
    ]);
    if (!response.ok || !shapes.ok || !shapes.body) throw Error("Dutch catalogue unavailable");
    const stream = shapes.body.pipeThrough(new DecompressionStream("gzip"));
    national = dutchAreas(await response.json(), await new Response(stream).json());
  }
  return national;
}

export const mapNames = ["Wereld", "Europa", "Nederland", "Mijn gebieden", ...Object.keys(pools).slice(2)];

export type Locality = Point & {
  id: string; name: string; municipality: string; province: string;
  codes: string[]; density?: number; boundary: number[][];
};
export type Road = [number, number, number, number, number];
export type Region = {
  id: string; country: string; parent: string | null; names: string[];
  continent: string; segments: number; rural: number;
  ids: number[]; boundary: number[][];
};

async function readShapes<T>(url: URL): Promise<T> {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw Error("Area catalogue unavailable");
  return new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).json();
}

const packs = new Map<string, Promise<Record<string, Road[]>>>();
export function countryRoads(country: string) {
  if (!packs.has(country)) {
    const files = import.meta.glob<string>("../../data/roads/*.bin", { query: "?url", import: "default" });
    const load = async () => {
      const url = country === "NL" ? new URL("../../data/roads.bin", import.meta.url)
        : new URL(await files["../../data/roads/" + country + ".bin"](), import.meta.url);
      return readShapes<Record<string, Road[]>>(url);
    };
    packs.set(country, load().catch(error => {
      packs.delete(country);
      throw error;
    }));
  }
  return packs.get(country)!;
}

export function loadRegions() {
  return readShapes<Region[]>(new URL("../../data/regions.bin", import.meta.url));
}

export async function listCatalogue() {
  const [neighbourhoods, localities, regions, roads] = await Promise.all([
    loadNetherlands(),
    readShapes<Locality[]>(new URL("../../data/localities.bin", import.meta.url)),
    loadRegions(),
    countryRoads("NL"),
  ]);
  for (const p of neighbourhoods) p.localRoads = roads[p.code];
  return { neighbourhoods, localities, regions: regions.filter(r => r.ids.length || r.segments), worldAreas, roads };
}
export type Catalogue = Awaited<ReturnType<typeof listCatalogue>>;
