export { prepareAtlas } from "./detail.ts";
import { practiceOrder } from "./analysis.ts";
import { loadRounds, playableCountries } from "./history.ts";
import "./learning.css";

export { explain, openGuide } from "./explain.ts";

// ISO 3166-1 alpha-2 codes of countries the player has met in individual Street View rounds,
// weakest first. Only countries the game can draw are listed. Empty without saved rounds.
export function practiceCountries(): string[] {
  return practiceOrder(loadRounds(), playableCountries());
}
