import { areaName } from "../game/world.ts";
import { locale, localize, translateMarkup } from "../i18n/i18n.ts";
import { confusions, countryStats, involving, otherSide } from "./analysis.ts";
import { facts, hasClues } from "./clues.ts";
import { loadRounds } from "./history.ts";
import { lt, number } from "./text.ts";
import { clueBlock, compareBlock, h, statsText } from "./view.ts";

export function openGuide(root: HTMLElement) {
  const guide = document.createElement("article");
  guide.className = "meta-guide";
  guide.innerHTML = `<h1>Metagids</h1>
    <label>Land<select></select></label>
    <div></div>
    <h2>Leer kijken</h2>
    <p>Vergelijk de kleur van de middenstreep met de kantstrepen. Kijk ook naar de vorm en de reflectoren van bermpaaltjes.</p>
    <p>Let op de dwarsbalken van elektriciteitspalen. Een zichtbaar dakrek of een onscherpe plek onder de camera kan iets zeggen over de opnameauto.</p>
    <p>Vergelijk de kleur en vorm van kentekenplaten voor en achter. Kijk naar meerdere geparkeerde auto’s.</p>
    <p>Let op de vegetatie buiten tuinen. Welke bomen, akkers of droge hellingen zie je op de achtergrond?</p>
    <p>Combineer meerdere aanwijzingen. Eén kenmerk is zelden uniek voor een land.</p>
    <a target="_blank" rel="noopener noreferrer" href="https://www.plonkit.net/beginners-guide">Plonk It ↗</a>
    <a target="_blank" rel="noopener noreferrer" href="https://geotips.net/">GeoTips ↗</a>`;
  translateMarkup(guide);
  const select = guide.querySelector("select")!;
  const card = guide.querySelector("div")!;
  localize(select, () => {
    const current = select.value || "NL";
    const codes = Object.keys(facts).sort((a, b) => areaName(a).localeCompare(areaName(b), locale));
    select.replaceChildren(...codes.map(code => new Option(areaName(code), code)));
    select.value = current;
  });
  select.onchange = () => explain(card, select.value);
  explain(card, select.value);
  root.replaceChildren(guide);
}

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
