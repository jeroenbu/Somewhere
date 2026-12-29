import { mapNames, type Place } from "./game/locations.ts";
import { areaName } from "./game/world.ts";
import { t, localize, translatedText, translateMarkup, locale } from "./i18n/i18n.ts";

const el = (id: string) => document.getElementById(id)!;
export const usesLists = (region: string) => region === "Nederland" || region === "Mijn gebieden";
export const blind = () => (el("blind") as HTMLInputElement | null)?.checked ?? false;

export function soloOptions(configurable: boolean, useStreet: boolean, setup: (root: HTMLElement) => void, loadLists: () => void) {
  const region = el("region") as HTMLSelectElement;
  for (const name of mapNames) region.add(new Option(name, name));
  translateMarkup(region);
  const info = document.createElement("p");
  info.className = "journey-info";
  if (configurable) {
    const settings = el("settings");
    if (!useStreet) {
      for (const item of settings.children) (item as HTMLElement).hidden = true;
      settings.hidden = false;
    } else {
      const label = document.createElement("label");
      label.className = "blind";
      label.innerHTML = '<input id="blind" type="checkbox">Blind reizen';
      translateMarkup(label);
      settings.append(label, info);
      el("blind").onchange = () => region.dispatchEvent(new Event("change"));
    }
    setup(settings);
    const keys = document.createElement("small");
    translatedText(keys, () => t("M kaart · H hint · R terug naar startplek · Enter bevestigen"));
    el("start").append(keys);
  }
  region.onchange = () => {
    translatedText(info, () => [
      region.value === "Herken de plek" ? t("Bezoek eerdere startplekken uit je atlas vanuit een andere kijkrichting. De afstandsregel vervalt.") :
        region.value === "Gericht oefenen" ? t("Oefen vooral landen waar je het verst naast zat. Zonder eerdere rondes speel je wereldwijd.") : "",
      blind() ? t("Je begint met de wereldkaart, zonder het gekozen gebied in beeld.") : "",
    ].filter(Boolean).join(" "));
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
