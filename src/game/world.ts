import { explainChoice } from "../choice-help.ts";
import { worldKey as key } from "../settings/keys.ts";
import { curatedKey } from "./version.ts";
import { historyLimit, pickWorld, type Difficulty } from "./game.ts";
import { worldAreas, type WorldArea } from "./locations.ts";
import { locale, t, translateMarkup } from "../i18n/i18n.ts";

let memory: WorldArea[] = [];
function recent() {
  try {
    const ids = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (Array.isArray(ids)) return ids.slice(-historyLimit)
      .filter(id => Number.isInteger(id) && worldAreas[id]).map(id => worldAreas[id]) as WorldArea[];
  } catch { /* Storage may be disabled or corrupt. */ }
  return memory;
}
let sessionOnly = false;
const history = () => sessionOnly ? memory : recent();

export function clearSelectionHistory() {
  memory = [];
  sessionOnly = false;
  for (const name of Object.keys(localStorage)) {
    if (/^somewhere\.(world|curated)\.recent\.v\d+$/.test(name)) localStorage.removeItem(name);
  }
  // An explicit empty list suppresses bootstrapping from the retained atlas.
  localStorage.setItem(curatedKey, "[]");
}

export function remember(area: WorldArea) {
  memory = [...history(), area].slice(-historyLimit);
  try {
    localStorage.setItem(key, JSON.stringify(memory.map(p => p.id)));
  } catch { sessionOnly = true; }
}

export function worldPicker(label: HTMLElement) {
  const select = document.createElement("select");
  for (const [value, text] of Object.entries({
    mixed: "Gemengd", easy: "Makkelijk · stad", hard: "Moeilijk · buitengebied",
  })) select.add(new Option(text, value));
  label.replaceChildren("Niveau", select);
  translateMarkup(label);
  explainChoice(select, value => value === "easy" ? "easy" : value === "hard" ? "hard" : "mixed");
  return (tried: WorldArea[], pool = worldAreas) => pickWorld(pool, history(), select.value as Difficulty, tried);
}

const names = new Map<string, Intl.DisplayNames>();
export function areaName(name: string) {
  if (!/^[A-Z]{2}$/.test(name)) return t(name);
  if (!names.has(locale)) names.set(locale, new Intl.DisplayNames([locale], { type: "region" }));
  return names.get(locale)!.of(name)!;
}
export function worldTitle(area: Pick<WorldArea, "title" | "country">) {
  return t("Omgeving van {place}", { place: area.title }) + " · " + areaName(area.country);
}
