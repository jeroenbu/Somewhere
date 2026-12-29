import { historyLimit, pickWorld, type Difficulty } from "./game.ts";
import { worldAreas, type WorldArea } from "./locations.ts";
import { locale, t, translateMarkup } from "../i18n/i18n.ts";

const key = "somewhere.world.recent.v1";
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
  return (tried: WorldArea[]) => pickWorld(worldAreas, history(), select.value as Difficulty, tried);
}

const names = new Map<string, Intl.DisplayNames>();
export function areaName(name: string) {
  if (!/^[A-Z]{2}$/.test(name)) return t(name);
  if (!names.has(locale)) names.set(locale, new Intl.DisplayNames([locale], { type: "region" }));
  return names.get(locale)!.of(name)!;
}
export function worldTitle(area: WorldArea) {
  return t("Omgeving van {place}", { place: area.title }) + " · " + areaName(area.country);
}
