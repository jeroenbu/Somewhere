import { t } from "./i18n.ts";
import { areaName } from "./world.ts";
import { nearbyCity } from "./game.ts";
import { worldAreas, type Place, type WorldArea } from "./locations.ts";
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
  const result = [t("Let op de wegmarkeringen, de rijrichting en de taal op borden.")];
  if (region !== "Nederland") {
    if (region !== "Europa") {
      result.push(t(place.lat < 0 ? "Zuidelijk halfrond" : "Noordelijk halfrond"));
      result.push(t(continent(place)));
    }
    result.push(areaName(place.country));
  }
  if (place.province) result.push(t(place.province));
  if ("continent" in place) {
    const near = nearbyCity(place as WorldArea, worldAreas);
    if (near) result.push(t("Binnen {radius} km van {city}", near));
  } else result.push(t(place.clue));
  return result;
}

export function startHints(root: HTMLElement, place?: Place, region?: string) {
  const steps = hints(place, region);
  const button = document.createElement("button");
  const message = document.createElement("span");
  message.setAttribute("aria-live", "polite");
  button.type = "button";
  button.textContent = t("Help me kijken");
  let next = 0;
  button.onclick = () => {
    message.textContent = steps[next++];
    button.textContent = next < steps.length ? t("Volgende hint") : t("Laatste hint");
    button.disabled = next === steps.length;
  };
  root.hidden = false;
  root.replaceChildren(message, button);
}
