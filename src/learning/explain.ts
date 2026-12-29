import { areaName } from "../game/world.ts";
import { localize } from "../i18n/i18n.ts";
import { confusions, countryStats, involving, otherSide } from "./analysis.ts";
import { hasClues } from "./clues.ts";
import { loadRounds } from "./history.ts";
import { lt, number } from "./text.ts";
import { clueBlock, compareBlock, h, statsText } from "./view.ts";

// Short note after a round: what to look for in this country, and what the saved rounds say about it.
// `country` is an ISO 3166-1 alpha-2 code. Anything else empties and hides `root`.
export function explain(root: HTMLElement, country: string): void {
  if (!/^[A-Z]{2}$/.test(country)) {
    root.replaceChildren();
    root.hidden = true;
    return;
  }
  const rounds = loadRounds();
  const row = countryStats(rounds).find(stats => stats.country === country);
  const mine = involving(confusions(rounds), country);
  root.hidden = false;
  root.classList.add("learning-explain");
  localize(root, () => {
    const name = areaName(country);
    const parts: (Node | false)[] = [h("h4", {}, lt("Waar herken je {country}?", { country: name })), clueBlock(country)];
    if (row) parts.push(...statsText(row).map(line => h("p", { class: "learn-history" }, line)));
    if (mine.length) {
      const top = mine[0], other = otherSide(top, country);
      parts.push(h("p", { class: "learn-history" },
        lt("Je verwisselt dit land vaker met {other} ({n}×).", { other: areaName(other), n: number(top.total) })),
        hasClues(other) && h("details", {}, h("summary", {}, lt("Vergelijk met {other}", { other: areaName(other) })), compareBlock(country, other)));
    }
    root.replaceChildren(...parts as Node[]);
  });
}
