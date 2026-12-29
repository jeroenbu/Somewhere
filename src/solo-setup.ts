import { explainChoice, movementHelp } from "./choice-help.ts";
import { mapNames, type Place } from "./game/locations.ts";
import { areaName } from "./game/world.ts";
import { t, localize, translatedText, translateMarkup, locale } from "./i18n/i18n.ts";

const el = (id: string) => document.getElementById(id)!;
export const usesLists = (region: string) => region === "Nederland" || region === "Mijn gebieden";

export function soloOptions(configurable: boolean, useStreet: boolean, setup: (root: HTMLElement) => void, loadLists: () => void) {
  const region = el("region") as HTMLSelectElement;
  for (const name of mapNames) region.add(new Option(name, name));
  translateMarkup(region);
  if (configurable) {
    const settings = el("settings");
    if (!useStreet) {
      for (const item of settings.children) (item as HTMLElement).hidden = true;
      settings.hidden = false;
    } else {
      explainChoice(region, () => region.value === "Mijn gebieden" ? "areas" : region.value === "Gericht oefenen" ? "practice"
        : region.value === "Herken de plek" ? "revisit" : "region");
      explainChoice(el("rounds"), "rounds");
      explainChoice(el("movement"), movementHelp);
    }
    setup(settings);
  }
  region.onchange = () => {
    el("difficulty").hidden = region.value !== "Wereld" && region.value !== "Gericht oefenen" && !usesLists(region.value);
    el("areas").hidden = !usesLists(region.value);
    el("error").textContent = "";
    if (usesLists(region.value)) loadLists();
  };
}

export function answerOptions(area: HTMLSelectElement, pool: Place[], province: boolean, hidden: boolean) {
  el("area-label").hidden = hidden;
  translatedText(el("area-label").querySelector("span")!, () => province ? t("Provincie") : t("Land"));
  area.value = "";
  const names = new Set(pool.map((p) => province ? p.province! : p.country));
  localize(area, () => {
    const choice = area.value;
    area.replaceChildren(new Option(t("Geen keuze"), ""));
    for (const name of [...names].sort((a, b) => areaName(a).localeCompare(areaName(b), locale)))
      area.add(new Option(areaName(name), name));
    area.value = choice;
  });
}
