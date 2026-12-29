import { points } from "./game.ts";
import { locale, t } from "./i18n.ts";

export function hintCount(count: number) {
  return count === 1 ? t("1 hint") : t("{n} hints", { n: count });
}

export function scoreLabel(km: number, hints: number, meta: boolean) {
  return points(km).toLocaleString(locale) + " / " + points(0).toLocaleString(locale)
    + " · " + hintCount(hints) + (meta ? " (" + t("inclusief meta") + ")" : "");
}
