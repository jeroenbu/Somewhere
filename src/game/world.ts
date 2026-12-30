import { explainChoice } from "../choice-help.ts";
import { worldKey as key } from "../settings/keys.ts";
import { curatedKey } from "./version.ts";
import { areaDetails, historyLimit, pickWorld, type AreaDetail, type CompassPoint, type Difficulty } from "./game.ts";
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
let details: Map<WorldArea, AreaDetail> | undefined;
export const directions: Record<CompassPoint, () => string> = {
  noorden: () => t("ten noorden"), noordoosten: () => t("ten noordoosten"), oosten: () => t("ten oosten"),
  zuidoosten: () => t("ten zuidoosten"), zuiden: () => t("ten zuiden"), zuidwesten: () => t("ten zuidwesten"),
  westen: () => t("ten westen"), noordwesten: () => t("ten noordwesten"),
};

// Tells apart World areas that share a name: "Amsterdam · road outside town, 19 km north · Netherlands".
export function areaLabel(area: WorldArea) {
  details ??= areaDetails(worldAreas);
  const detail = details.get(area);
  let text = area.title;
  if (detail) {
    text += " · " + t(area.clue);
    if (detail.direction && detail.km)
      text += ", " + t("{km} km {direction}", { km: detail.km, direction: directions[detail.direction]() });
    if (detail.variant) text += " (" + detail.variant + ")";
  }
  return text + " · " + areaName(area.country);
}

export function worldTitle(area: Pick<WorldArea, "title" | "country">) {
  return t("Omgeving van {place}", { place: area.title }) + " · " + areaName(area.country);
}
