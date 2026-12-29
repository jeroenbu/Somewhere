import { hintCount, stepLabel } from "./score.ts";
import { t, localize, translateMarkup } from "./i18n/i18n.ts";
import { areaName } from "./game/world.ts";
import { nearbyCity } from "./game/game.ts";
import { worldAreas, type ListArea, type Place, type WorldArea } from "./game/locations.ts";
import "./hints.css";

const continents: Record<string, string> = {
  Europe: "Europa", Asia: "Azië", Africa: "Afrika", Oceania: "Oceanië",
  NorthAmerica: "Noord-Amerika", SouthAmerica: "Zuid-Amerika",
};

function continent(place: Place) {
  if ("continent" in place) return continents[(place as WorldArea).continent];
  // The regional maps are European. Named journeys also use these countries.
  switch (place.country) {
    case "Canada": case "Verenigde Staten": case "Mexico": return "Noord-Amerika";
    case "Peru": case "Argentinië": case "Brazilië": return "Zuid-Amerika";
    case "Australië": case "Nieuw-Zeeland": return "Oceanië";
    case "Zuid-Afrika": return "Afrika";
    case "Japan": case "Thailand": case "Singapore": return "Azië";
    default: return "Europa";
  }
}

function hints(place?: Place, region?: string) {
  if (!place) return [
    t("Kijk naar het landschap rond de vuurtoren."),
    t("Je staat op een eiland in de Noordzee."),
    t("Nederland"), t("Noord-Holland"),
  ];
  if (!place.country) return [t(place.clue)];
  const foreign = (place as ListArea).foreign;
  if (foreign) place = foreign;
  const result = [t("Let op de wegmarkeringen, de rijrichting en de taal op borden.")];
  if (region !== "Nederland") {
    if (region !== "Europa") {
      result.push(t(place.lat < 0 ? "Zuidelijk halfrond" : "Noordelijk halfrond"));
      if (!/^[A-Z]{2}$/.test(place.country) || "continent" in place) result.push(t(continent(place)));
    }
    result.push(areaName(place.country));
  }
  if ("municipality" in place) {
    result.push(t(place.clue), t(place.province!));
    return result;
  }
  if (place.province) result.push(t(place.province));
  if ("continent" in place) {
    const near = nearbyCity(place as WorldArea, worldAreas);
    if (near) result.push(t("Binnen {radius} km van {city}", near));
  } else result.push(t(place.clue));
  return result;
}

export function startHints(root: HTMLElement, place?: Place, region?: string) {
  const button = document.createElement("button");
  const message = document.createElement("span");
  message.setAttribute("aria-live", "polite");
  button.type = "button";
  const counter = document.createElement("small");
  const guide = document.createElement("details");
  guide.innerHTML = `<summary></summary>
    <p>Vergelijk de kleur van de middenstreep met de kantstrepen. Kijk ook naar de vorm en de reflectoren van bermpaaltjes.</p>
    <p>Let op de dwarsbalken van elektriciteitspalen. Een zichtbaar dakrek of een onscherpe plek onder de camera kan iets zeggen over de opnameauto.</p>
    <p>Vergelijk de kleur en vorm van kentekenplaten voor en achter. Kijk naar meerdere geparkeerde auto’s.</p>
    <p>Let op de vegetatie buiten tuinen. Welke bomen, akkers of droge hellingen zie je op de achtergrond?</p>
    <p>Combineer meerdere aanwijzingen. Eén kenmerk is zelden uniek voor een land.</p>
    <a target="_blank" rel="noopener noreferrer" href="https://www.plonkit.net/beginners-guide">Plonk It ↗</a>
    <a target="_blank" rel="noopener noreferrer" href="https://geotips.net/">GeoTips ↗</a>`;
  translateMarkup(guide);
  let next = 0;
  let meta = false;
  let steps = 0;
  const usage = () => ({ hints: next + Number(meta), meta, steps });
  function render() {
    const clues = hints(place, region);
    counter.textContent = hintCount(usage().hints) + (steps ? " · " + stepLabel(steps) : "");
    guide.querySelector("summary")!.textContent = meta ? t("Metagids") : t("Metagids (+1 hint)");
    message.textContent = next ? clues[next - 1] : "";
    button.disabled = next === clues.length;
    button.textContent = !next ? t("Help me kijken") : button.disabled ? t("Laatste hint") : t("Volgende hint");
  }
  button.onclick = () => { next++; render(); };
  guide.ontoggle = () => {
    if (guide.open && !meta) { meta = true; render(); }
  };
  localize(root, render);
  root.hidden = false;
  root.replaceChildren(message, button, counter, guide);
  return Object.assign(usage, { step() { steps++; render(); } });
}
