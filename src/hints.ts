import { hintCount, stepLabel } from "./score.ts";
import { t, localize } from "./i18n/i18n.ts";
import { areaName } from "./game/world.ts";
import { nearbyCity } from "./game/game.ts";
import { continents, worldAreas, type ListArea, type Place, type WorldArea } from "./game/locations.ts";
import { levels, type Level } from "./map-choice/choice.ts";
import "./hints.css";

function continent(place: Place) {
  if ("continent" in place) return continents[(place as WorldArea).continent as keyof typeof continents];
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

// Skip what the player already knows from the chosen map.
function hints(place: Place | undefined, known: Level) {
  if (!place) return [
    t("Kijk naar het landschap rond de vuurtoren."),
    t("Je staat op een eiland in de Noordzee."),
    t("Nederland"), t("Noord-Holland"),
  ];
  if (!place.country) return [t(place.clue)];
  const foreign = (place as ListArea).foreign;
  if (foreign) place = foreign;
  const result = [t("Let op de wegmarkeringen, de rijrichting en de taal op borden.")];
  const level = levels.indexOf(known);
  if (level < 2) {
    if (level < 1) {
      result.push(t(place.lat < 0 ? "Zuidelijk halfrond" : "Noordelijk halfrond"));
      if (!/^[A-Z]{2}$/.test(place.country) || "continent" in place) result.push(t(continent(place)));
    }
    result.push(areaName(place.country));
  }
  if ("municipality" in place) {
    result.push(t(place.clue));
    if (level < 3) result.push(t(place.province!));
    return result;
  }
  if (place.province) result.push(t(place.province));
  if ("continent" in place) {
    const near = nearbyCity(place as WorldArea, worldAreas);
    if (near) result.push(t("Binnen {radius} km van {city}", near));
  } else result.push(t(place.clue));
  return result;
}

export function startHints(root: HTMLElement, place?: Place, known: Level = "world") {
  const button = document.createElement("button");
  const message = document.createElement("span");
  message.setAttribute("aria-live", "polite");
  button.type = "button";
  const counter = document.createElement("small");
  let next = 0;
  let steps = 0, jumpCost = 0;
  const usage = () => ({ hints: next, steps, jumpCost });
  function render() {
    const clues = hints(place, known);
    counter.textContent = hintCount(usage().hints) + (steps || jumpCost ? " · " + stepLabel(steps, jumpCost) : "");
    message.textContent = next ? clues[next - 1] : "";
    button.disabled = next === clues.length;
    button.textContent = !next ? t("Help me kijken") : button.disabled ? t("Laatste hint") : t("Volgende hint");
  }
  button.onclick = () => { next++; render(); };
  localize(root, render);
  root.hidden = false;
  root.replaceChildren(message, button, counter);
  return Object.assign(usage, { step(cost = 1) {
    if (cost === 1) steps++;
    else jumpCost += cost;
    render();
  } });
}
