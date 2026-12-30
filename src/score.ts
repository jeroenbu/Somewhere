import { points } from "./game/game.ts";
import { locale, t } from "./i18n/i18n.ts";

// Each cheer reaches up to a share of the chosen map, so 77 km counts as near on the
// World map but not within the Netherlands. Larger maps share the limits of the World.
const cheers = [
  ["Voltreffer!", .01, 15], ["Heel dichtbij!", .04, 80], ["Goed gezien!", .12, 250], ["Op de goede weg", .3, 750],
] as const;
// The size is the diagonal of the map in kilometres.
export function verdict(km: number, size = Infinity) {
  // Even in one neighbourhood, a pin within a few hundred metres hits the spot.
  return cheers.find(([, share, limit]) => km <= Math.min(limit, share * Math.max(size, 25)))?.[0] ?? "Ver van huis";
}

export function hintCount(count: number) {
  return count === 1 ? t("1 hint") : t("{n} hints", { n: count });
}

export function stepLabel(steps: number, jumpCost = 0) {
  const walking = steps === 1 ? t("1 stap · −1 punt") : t("{n} stappen · −{n} punten", { n: steps });
  return [steps && walking, jumpCost && t("Sprongen · −{n} punten", { n: jumpCost })].filter(Boolean).join(" · ");
}

export function scoreLabel(km: number, hints: number, meta: boolean, steps = 0, jumpCost = 0) {
  return points(km, steps, jumpCost).toLocaleString(locale) + " / " + points(0).toLocaleString(locale)
    + " · " + hintCount(hints) + (meta ? " (" + t("inclusief meta") + ")" : "")
    + (steps || jumpCost ? " · " + stepLabel(steps, jumpCost) : "");
}
