import { points } from "./game/game.ts";
import { locale, t } from "./i18n/i18n.ts";

// The points already follow the size of the chosen map, so the cheer needs nothing else.
const cheers = [["Voltreffer!", 900], ["Heel dichtbij!", 700], ["Goed gezien!", 400], ["Op de goede weg", 150]] as const;
export const verdict = (score: number) => cheers.find(([, least]) => score >= least)?.[0] ?? "Ver van huis";

export function hintCount(count: number) {
  return count === 1 ? t("1 hint") : t("{n} hints", { n: count });
}

export function stepLabel(steps: number, jumpCost = 0) {
  const walking = steps === 1 ? t("1 stap · −1 punt") : t("{n} stappen · −{n} punten", { n: steps });
  return [steps && walking, jumpCost && t("Sprongen · −{n} punten", { n: jumpCost })].filter(Boolean).join(" · ");
}

export function scoreLabel(km: number, hints: number, meta: boolean, steps = 0, jumpCost = 0, halfScore?: number) {
  return points(km, steps, jumpCost, halfScore).toLocaleString(locale) + " / " + points(0).toLocaleString(locale)
    + " · " + hintCount(hints) + (meta ? " (" + t("inclusief meta") + ")" : "")
    + (steps || jumpCost ? " · " + stepLabel(steps, jumpCost) : "");
}
