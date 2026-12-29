import { points } from "./game/game.ts";
import { locale, t } from "./i18n/i18n.ts";

export function hintCount(count: number) {
  return count === 1 ? t("1 hint") : t("{n} hints", { n: count });
}

export function stepLabel(steps: number) {
  return steps === 1 ? t("1 stap · −1 punt") : t("{n} stappen · −{n} punten", { n: steps });
}

export function scoreLabel(km: number, hints: number, meta: boolean, steps = 0) {
  return points(km, steps).toLocaleString(locale) + " / " + points(0).toLocaleString(locale)
    + " · " + hintCount(hints) + (meta ? " (" + t("inclusief meta") + ")" : "")
    + (steps ? " · " + stepLabel(steps) : "");
}
