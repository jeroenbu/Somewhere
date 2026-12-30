import { distanceText } from "../i18n/i18n.ts";
import { areaName } from "../game/world.ts";
import { compare, dimensions, facts, hasClues, type Dimension, type Note } from "./clues.ts";
import { lt, languageName, list, number, scriptName } from "./text.ts";
import type { CountryStats } from "./analysis.ts";

type Child = Node | string | false | undefined | null;
type Attrs = Record<string, string | number | boolean | undefined>;

// Small DOM builder. Text always goes in as text nodes, so saved notes can never become markup.
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value === undefined) continue;
    // ARIA states are strings, so both "true" and "false" must be written out.
    if (typeof value === "boolean" && name.startsWith("aria-")) element.setAttribute(name, String(value));
    else if (value !== false) element.setAttribute(name, value === true ? "" : String(value));
  }
  element.append(...children.filter((child): child is Node | string => !!child || child === ""));
  return element;
}

export function s<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Attrs = {}) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attrs)) if (value !== undefined) element.setAttribute(name, String(value));
  return element;
}

// Weak scores run orange, strong scores run deep teal. The light middle keeps both ends legible
// without relying on red against green, and every colour on the map is repeated as a number.
const stops: [number, number, number][] = [[204, 72, 37], [242, 228, 184], [18, 74, 70]];
export const rampCss = "linear-gradient(90deg, rgb(204 72 37), rgb(242 228 184), rgb(18 74 70))";
export function ramp(value: number) {
  const x = Math.min(1, Math.max(0, value)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  const [a, b] = [stops[i], stops[i + 1]];
  return "rgb(" + a.map((from, k) => Math.round(from + (b[k] - from) * (x - i))).join(" ") + ")";
}

export const dimensionLabels: Record<Dimension, string> = {
  side: "Rijrichting", languages: "Talen op borden", letters: "Letters op borden",
  scripts: "Schrift op borden", sun: "Middagzon, buiten de tropen",
};
export const noteTexts: Record<Note, string> = {
  yellowCentre: "Gele middenlijnen komen veel voor, maar andere landen gebruiken ze ook.",
  irish: "Borden tonen vaak Iers en Engels naast elkaar.",
  welsh: "In Wales en delen van Schotland staat op borden soms ook Welsh of Gaelisch.",
  frisian: "In Friesland staan plaatsnamen vaak ook in het Fries.",
  belgium: "De taal van borden hangt af van het gewest: Nederlands in Vlaanderen, Frans in Wallonië, een klein Duitstalig gebied in het oosten en beide in Brussel.",
  swiss: "De taal van borden hangt af van het kanton: Duits, Frans, Italiaans of in een klein gebied Reto-Romaans.",
  spain: "In sommige regio's staan ook Catalaanse, Baskische of Galicische plaatsnamen op borden.",
  finland: "Aan de kust en in Zweedstalige streken staan borden vaak in het Fins en het Zweeds.",
  quebec: "In Québec staan borden in het Frans.",
  india: "Borden combineren vaak Engels met Hindi of het schrift van de deelstaat.",
  serbia: "Op borden komen zowel Cyrillisch als Latijns schrift voor.",
};

export const dimensionLabel = (dimension: Dimension) => lt(dimensionLabels[dimension]);

// Localised value of one clue dimension, or undefined when the country has nothing to say about it.
export function dimensionValue(country: string, dimension: Dimension): string | undefined {
  const data = facts[country];
  if (!data) return undefined;
  switch (dimension) {
    case "side": return data.side === "left" ? lt("Links verkeer") : lt("Rechts verkeer");
    case "languages": return list(data.languages.map(languageName));
    case "letters": return data.letters;
    case "scripts": return data.scripts && list(data.scripts.map(scriptName));
    case "sun": return data.sun && (data.sun === "north" ? lt("Meestal in het noorden") : lt("Meestal in het zuiden"));
  }
}

// Everything the player can use to recognise a country, with a reminder that no single clue settles it.
export function clueBlock(country: string): HTMLElement {
  const block = h("div", { class: "learn-clues" });
  if (!hasClues(country)) {
    block.append(h("p", { class: "learn-muted" }, lt("Voor dit land hebben we nog geen aanwijzingen.")));
    return block;
  }
  const rows = h("dl");
  for (const dimension of dimensions) {
    const value = dimensionValue(country, dimension);
    if (value) rows.append(h("dt", {}, dimensionLabel(dimension)), h("dd", {}, value));
  }
  block.append(rows);
  const notes = facts[country].notes ?? [];
  if (notes.length) block.append(h("ul", {}, ...notes.map(note => h("li", {}, lt(noteTexts[note])))));
  block.append(h("p", { class: "learn-muted" }, lt("Zie dit als richtlijn. Eén aanwijzing bewijst nog geen land, en er zijn regionale uitzonderingen.")));
  return block;
}

// Side-by-side clues for two countries that were mixed up. Rows that differ come first and say so in words.
export function compareBlock(a: string, b: string): HTMLElement {
  const block = h("div", { class: "learn-compare" });
  const result = compare(a, b);
  if (!result.known) {
    block.append(h("p", { class: "learn-muted" }, lt("Voor dit paar hebben we nog niet genoeg aanwijzingen om te vergelijken.")));
    return block;
  }
  const item = (dimension: Dimension, differs: boolean) => h("li", { class: differs ? "differs" : "" },
    h("strong", {}, dimensionLabel(dimension)),
    h("span", { class: "learn-verdict" }, differs ? lt("Verschilt") : lt("Gelijk")),
    h("span", {}, areaName(a) + ": " + (dimensionValue(a, dimension) ?? "–")),
    h("span", {}, areaName(b) + ": " + (dimensionValue(b, dimension) ?? "–")));
  const table = h("ul", { class: "learn-compare-list" },
    ...result.differ.map(d => item(d, true)), ...result.alike.map(d => item(d, false)));
  block.append(table, h("p", { class: "learn-muted" }, result.differ.length
    ? lt("Let eerst op: {clues}.", { clues: list(result.differ.map(dimensionLabel)).toLowerCase() })
    : lt("Op deze aanwijzingen verschillen ze niet. Kijk naar het landschap en andere details.")));
  return block;
}

export function plural(count: number, one: string, many: string) {
  return count === 1 ? lt(one) : lt(many, { n: number(count) });
}

// One sentence with the numbers, plus a caution when there are too few rounds to read much into them.
export function statsText(stats: CountryStats | undefined): string[] {
  if (!stats) return [lt("Nog geen rondes in dit land.")];
  const lines = [
    plural(stats.rounds, "1 ronde", "{n} rondes") + " · " +
      lt("gemiddeld {points} punten", { points: number(stats.avgPoints) }) + " · " +
      lt("gemiddeld {km} ernaast", { km: distanceText(stats.avgKm, 0) }),
    lt("In {share}% van je rondes stond je pin in het juiste land.", { share: number(stats.hitRate * 100) }),
  ];
  if (!stats.enough) lines.push(lt("Dit zijn weinig rondes. Lees het als een eerste indruk, niet als een oordeel."));
  return lines;
}
