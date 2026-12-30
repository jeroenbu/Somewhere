import { explainChoice, movementHelp } from "./choice-help.ts";
import { mapChoice } from "./map-choice/index.ts";
import { isTheme, isWeakest, myAreas } from "./map-choice/choice.ts";

const el = (id: string) => document.getElementById(id)!;

export function soloOptions(configurable: boolean, useStreet: boolean, setup: (root: HTMLElement) => void, loadLists: () => void, rescale: () => void) {
  const region = el("region") as HTMLButtonElement;
  mapChoice(region);
  if (configurable) {
    const settings = el("settings");
    if (!useStreet) {
      for (const item of settings.children) (item as HTMLElement).hidden = true;
      settings.hidden = false;
    } else {
      explainChoice(region, () => region.value === myAreas ? "areas" : isWeakest(region.value) ? "practice"
        : isTheme(region.value) ? "theme" : "region");
      explainChoice(el("rounds"), "rounds");
      explainChoice(el("movement"), movementHelp);
    }
    setup(settings);
  }
  region.onchange = () => {
    el("difficulty").hidden = isTheme(region.value);
    el("areas").hidden = region.value !== myAreas;
    el("error").textContent = "";
    if (region.value === myAreas) loadLists();
    rescale();
  };
}
