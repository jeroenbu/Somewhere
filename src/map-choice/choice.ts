import { continents, worldAreas, themes, weakest, type ListArea, type WorldArea } from "../game/locations.ts";
import { listBounds, mainland } from "../game/game.ts";
import type { List } from "../lists.ts";

// A map choice is one string: "Wereld", "K:<continent>", an area key such as
// "C:NL", "P:Friesland", "R:IT:Toscana" or "NE:BEL-3480", "L:<list id>",
// a theme, the weakest countries, or the list editor.
export const everywhere = "Wereld";
export const myAreas = "Mijn gebieden";

export const provinces = ["Drenthe", "Flevoland", "Friesland", "Gelderland", "Groningen", "Limburg",
  "Noord-Brabant", "Noord-Holland", "Overijssel", "Utrecht", "Zeeland", "Zuid-Holland"];

// How much the player knows from the choice itself, so hints and questions can skip it.
export const levels = ["world", "continent", "country", "region"] as const;
export type Level = typeof levels[number];
export function knownLevel(choice: string, areas: ListArea[] = []): Level {
  if (choice.startsWith("K:")) return "continent";
  if (/^(P|NE):/.test(choice)) return "region";
  // A saved area may lie within one country or region. A parent region such as
  // Tuscany leaves its provinces to guess, but Valle d'Aosta has just one.
  const single = (value: (area: ListArea) => string) => areas.length > 0 && new Set(areas.map(value)).size === 1;
  if (single(area => area.foreign?.country ?? "NL")) return single(area => area.province) ? "region" : "country";
  if (/^(C|R):/.test(choice)) return "country";
  return single(area => area.foreign?.continent ?? "Europe") ? "continent" : "world";
}

// The area keys to draw from. An empty set stands for all of the Netherlands,
// which alternates between provinces. Undefined means the choice is no area.
export function areaKeys(choice: string, lists: List[]): Set<string> | undefined {
  if (choice === "C:NL") return new Set();
  if (/^(C|P|R|NE):/.test(choice)) return new Set([choice]);
  if (!choice.startsWith("L:")) return;
  const list = lists.find(row => "L:" + row.id === choice);
  return list && new Set(list.keys);
}

const byContinent = new Map<string, WorldArea[]>();
for (const area of worldAreas) {
  const key = "K:" + area.continent;
  if (!byContinent.has(key)) byContinent.set(key, []);
  byContinent.get(key)!.push(area);
}
// Stable arrays: the World draw caches its index per pool.
export const continentAreas = (choice: string) => byContinent.get(choice);
export const countriesIn = (choice: string) => [...new Set(byContinent.get(choice)?.map(area => area.country))];
export const continentOf = (country: string) => "K:" + worldAreas.find(area => area.country === country)!.continent;

// Frame a continent or country by its starting areas, which leaves out remote islands.
export function choiceBounds(choice: string) {
  const areas = continentAreas(choice) ?? worldAreas.filter(area => "C:" + area.country === choice);
  // One or two places say nothing about the size of a country such as Singapore.
  if (areas.length < 3) return;
  const lat = areas.map(area => area.lat), lng = areas.map(area => area.lng);
  return { south: Math.min(...lat), north: Math.max(...lat), west: Math.min(...lng), east: Math.max(...lng) };
}

// The frame that sets the scale of points and budgets. It leaves out remote land,
// and a country counts the same on its own as within a saved area.
export function scaleBounds(choice: string, keys: Iterable<string> = [], areas: ListArea[] = []) {
  const bounds = choiceBounds(choice);
  if (bounds) return bounds;
  const boxes = new Map([...keys].filter(key => key.startsWith("C:")).map(key => [key, choiceBounds(key)]));
  const outlines = new Map<number[][], ListArea[]>();
  for (const area of areas) {
    if (boxes.get("C:" + (area.foreign?.country ?? "NL"))) continue;
    const shape = area.constraint ?? area.boundary;
    if (!outlines.has(shape)) outlines.set(shape, []);
    // A group of roads has no position of its own.
    if (!area.roadGroup) outlines.get(shape)!.push(area);
  }
  const shapes = [...outlines].map(([shape, places]) => mainland(shape, places));
  for (const box of boxes.values()) {
    if (box) shapes.push([[box.west, box.south, box.east, box.north].map(degrees => degrees * 1e5)]);
  }
  return shapes.length ? listBounds(shapes.map(boundary => ({ boundary }))) : undefined;
}

export function validFavourites(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(key => typeof key === "string" && !!key) && new Set(value).size === value.length;
}
export function readFavourites(raw: string | null): string[] {
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    // Keep what is readable, so the next star does not wipe the others.
    return Array.isArray(value) ? [...new Set(value.filter(key => typeof key === "string" && !!key))] : [];
  } catch { return []; }
}
export const toggleFavourite = (favourites: string[], key: string) =>
  favourites.includes(key) ? favourites.filter(item => item !== key) : [...favourites, key];

// Stored favourites may name a map that never existed or has since been retired.
// Regions abroad and saved areas are looked up elsewhere.
const countries = new Set(worldAreas.map(area => area.country));
export function knownChoice(choice: string) {
  const [type, a, b] = choice.split(":");
  switch (type) {
    case "K": return Object.hasOwn(continents, a ?? "");
    case "C": return countries.has(a);
    case "P": return provinces.includes(a);
    case "R": return countries.has(a) && !!b;
    case "NE": case "L": return !!a;
    default: return [everywhere, myAreas, weakest, ...themes].includes(choice);
  }
}

export const isTheme = (choice: string) => themes.includes(choice);
export const isWeakest = (choice: string) => choice === weakest;
