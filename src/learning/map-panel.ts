import { geoCentroid } from "d3-geo";
import { points } from "../game/game.ts";
import { areaName } from "../game/world.ts";
import { worldAreas } from "../game/locations.ts";
import { locale, localize } from "../i18n/i18n.ts";
import { confusions, countryStats, involving, otherSide, weakest, type Confusion, type CountryStats, type Round } from "./analysis.ts";
import { countryPath, countryShapes, projection } from "./countries.ts";
import { playableCountries } from "./history.ts";
import { lt, number } from "./text.ts";
import { clueBlock, compareBlock, h, plural, ramp, rampCss, s, statsText } from "./view.ts";

type Metric = "score" | "country";

// Mean of the catalogue places, for countries too small to have a polygon on the coarse map.
function anchor(code: string) {
  const own = worldAreas.filter(area => area.country === code);
  if (!own.length) {
    const shape = countryShapes().find(item => item.code === code);
    if (!shape) return undefined;
    const [lng, lat] = geoCentroid(shape.feature);
    return { lat, lng };
  }
  return { lat: own.reduce((sum, a) => sum + a.lat, 0) / own.length, lng: own.reduce((sum, a) => sum + a.lng, 0) / own.length };
}

export function mapPanel(host: HTMLElement, rounds: Round[], focus?: string) {
  const stats = new Map(countryStats(rounds).map(row => [row.country, row]));
  const ranked = weakest(rounds);
  const pairs = confusions(rounds);
  const playable = new Set([...playableCountries(), ...stats.keys()]);
  let metric: Metric = "score";
  let selected: string | undefined = focus && playable.has(focus) ? focus : undefined;
  let partner: string | undefined;

  const value = (row?: CountryStats) => row === undefined ? undefined
    : metric === "score" ? row.avgPoints / points(0) : row.hitRate;
  const readout = (row: CountryStats) => metric === "score"
    ? lt("{points} punten", { points: number(row.avgPoints) }) : lt("{share}% juiste land", { share: number(row.hitRate * 100) });
  const label = (code: string) => {
    const row = stats.get(code);
    return areaName(code) + (row ? ": " + readout(row) + ", " + plural(row.rounds, "1 ronde", "{n} rondes") : "");
  };

  function build() {
    host.replaceChildren();
    const sorted = [...playable].sort((a, b) => areaName(a).localeCompare(areaName(b), locale));
    const intro = h("p", { class: "learn-intro" }, stats.size
      ? lt("Elke kleur laat zien hoe je in dat land scoorde. Kies een land voor de details en aanwijzingen. Alleen individuele Street View-rondes tellen mee. Alle scores staan hier op de schaal van de wereldkaart, ook van een kleinere kaart.")
      : lt("Speel Street View-rondes en deze kaart kleurt in per land. Je kunt nu al een land kiezen om de aanwijzingen te lezen."));
    const toggle = h("div", { class: "learn-metrics", role: "group", "aria-label": lt("Kleur op basis van") });
    for (const [id, text] of [["score", "Gemiddelde score"], ["country", "Pin in het juiste land"]] as const) {
      const button = h("button", { type: "button", "aria-pressed": metric === id }, lt(text));
      button.onclick = () => {
        metric = id;
        for (const other of toggle.children) other.setAttribute("aria-pressed", String(other === button));
        paint();
      };
      toggle.append(button);
    }
    const picker = h("select", { "aria-label": lt("Kies een land") });
    picker.append(new Option(lt("Kies een land"), ""));
    for (const code of sorted) picker.add(new Option(areaName(code), code));
    picker.value = selected ?? "";
    picker.onchange = () => select(picker.value || undefined);

    const svg = s("svg", { viewBox: "0 0 720 360", role: "group", "aria-label": lt("Wereldkaart gekleurd naar je prestaties per land") });
    const land = s("g");
    const small = new Set<string>();
    for (const shape of countryShapes()) {
      const [[west, south], [east, north]] = shape.bounds;
      if (playable.has(shape.code) && east >= west && Math.max(east - west, north - south) < 1) {
        small.add(shape.code);
        continue;
      }
      const d = countryPath(shape.code);
      if (!d) continue;
      const path = s("path", { d, "data-country": shape.code, class: "learn-land" });
      if (playable.has(shape.code)) activate(path, shape.code);
      else path.setAttribute("aria-hidden", "true");
      land.append(path);
    }
    const dots = s("g");
    for (const code of playable) {
      if (!small.has(code) && countryPath(code)) continue;
      const at = anchor(code);
      if (!at) continue;
      const [x, y] = projection([at.lng, at.lat])!;
      const dot = s("circle", { cx: x, cy: y, r: 4.5, "data-country": code, class: "learn-land learn-dot" });
      activate(dot, code);
      dots.append(dot);
    }
    const mark = s("g", { class: "learn-selected", "aria-hidden": "true" });
    svg.append(land, dots, mark);

    const legend = h("div", { class: "learn-legend" },
      h("span", {}, metric === "score" ? lt("Lagere score") : lt("Zelden juist")),
      h("span", { class: "learn-ramp", style: "background:" + rampCss, "aria-hidden": "true" }),
      h("span", {}, metric === "score" ? lt("Hogere score") : lt("Vaak juist")),
      h("span", { class: "learn-nodata" }, lt("Nog niet gespeeld")),
      h("span", { class: "learn-fewkey" }, lt("Lichter: minder dan 3 rondes")));

    const detail = h("aside", { class: "learn-detail", "aria-live": "polite" });
    const countries = h("ul", { class: "learn-countries" });
    const pairList = h("ul", { class: "learn-pairs" });

    host.append(h("section", { class: "learn-map" }, intro,
      h("div", { class: "learn-bar" }, toggle, h("label", {}, h("span", {}, lt("Land")), picker)),
      h("div", { class: "learn-layout" },
        h("div", {}, svg, legend, h("h3", {}, lt("Je landen, zwakste eerst")), countries), detail),
      h("h3", {}, lt("Vaak door elkaar gehaald")), pairList));

    function activate(node: SVGElement, code: string) {
      node.setAttribute("tabindex", "0");
      node.setAttribute("role", "button");
      node.addEventListener("click", () => select(code));
      node.addEventListener("keydown", event => {
        if ((event as KeyboardEvent).key === "Enter" || (event as KeyboardEvent).key === " ") {
          event.preventDefault();
          select(code);
        }
      });
    }

    function paint() {
      for (const node of svg.querySelectorAll<SVGElement>("[data-country]")) {
        const code = node.dataset.country!;
        const row = stats.get(code);
        const v = value(row);
        node.style.fill = v === undefined ? "" : ramp(v);
        node.classList.toggle("few", !!row && !row.enough);
        node.setAttribute("aria-label", label(code));
      }
      legend.children[0].textContent = metric === "score" ? lt("Lagere score") : lt("Zelden juist");
      legend.children[2].textContent = metric === "score" ? lt("Hogere score") : lt("Vaak juist");
      (legend.querySelector(".learn-fewkey") as HTMLElement).hidden = ![...stats.values()].some(row => !row.enough);
      countries.replaceChildren(...(stats.size ? ranked.map(row => {
        const code = row.country;
        const button = h("button", { type: "button", "aria-pressed": code === selected, "data-country": code },
          h("span", { class: "learn-chip", style: "background:" + ramp(value(row)!), "aria-hidden": "true" }),
          h("span", { class: "learn-name" }, areaName(code)),
          h("small", {}, readout(row) + " · " + plural(row.rounds, "1 ronde", "{n} rondes") + (row.enough ? "" : " · " + lt("weinig rondes"))));
        button.onclick = () => select(code);
        return h("li", {}, button);
      }) : [h("li", { class: "learn-muted" }, lt("Nog geen rondes om te tonen."))]));
    }

    function pairRow(pair: Confusion) {
      // The country missed more often comes first.
      const [first, second] = pair.aAsB >= pair.bAsA ? [pair.a, pair.b] : [pair.b, pair.a];
      const button = h("button", { type: "button" },
        h("strong", {}, areaName(first) + " ↔ " + areaName(second)),
        h("small", {}, [
          pair.aAsB && lt("{n}× pin in {guess} bij een plek in {actual}", { n: pair.aAsB, guess: areaName(pair.b), actual: areaName(pair.a) }),
          pair.bAsA && lt("{n}× pin in {guess} bij een plek in {actual}", { n: pair.bAsA, guess: areaName(pair.a), actual: areaName(pair.b) }),
        ].filter(Boolean).join(" · ")));
      button.onclick = () => { partner = second; select(first, true); };
      return h("li", {}, button);
    }

    function renderDetail() {
      const code = selected;
      if (!code) {
        detail.replaceChildren(h("p", { class: "learn-muted" }, lt("Kies een land op de kaart, in de lijst of in het keuzemenu.")));
        return;
      }
      const row = stats.get(code);
      const mine = involving(pairs, code);
      const children: (Node | false)[] = [
        h("h3", {}, areaName(code)),
        ...statsText(row).map(line => h("p", {}, line)),
        h("h4", {}, lt("Waar let je op?")), clueBlock(code),
      ];
      if (mine.length) {
        children.push(h("h4", {}, lt("Vaak verward met")), h("div", { class: "learn-actions" }, ...mine.map(pair => {
          const other = otherSide(pair, code);
          const button = h("button", { type: "button", "aria-pressed": partner === other },
            areaName(other) + " (" + number(pair.total) + "×)");
          button.onclick = () => { partner = partner === other ? undefined : other; renderDetail(); };
          return button;
        })));
        if (partner && mine.some(pair => otherSide(pair, code) === partner)) children.push(compareBlock(code, partner));
      }
      detail.replaceChildren(...children.filter((child): child is Node => !!child));
    }

    function select(code: string | undefined, fromPair = false) {
      if (code !== selected && !fromPair) partner = undefined;
      selected = code;
      picker.value = code ?? "";
      mark.replaceChildren();
      if (code) {
        const shape = countryShapes().find(item => item.code === code);
        const d = countryPath(code);
        if (d) mark.append(s("path", { d, class: "learn-outline" }));
        const centre = shape ? geoCentroid(shape.feature) as [number, number] : (() => { const a = anchor(code); return a ? [a.lng, a.lat] as [number, number] : undefined; })();
        if (centre) {
          const [x, y] = projection(centre)!;
          mark.append(s("circle", { cx: x, cy: y, r: 11, class: "learn-ring" }));
        }
      }
      for (const button of countries.querySelectorAll("button")) button.setAttribute("aria-pressed", String(button.dataset.country === code));
      renderDetail();
    }

    pairList.replaceChildren(...(pairs.length ? pairs.map(pairRow) : [h("li", { class: "learn-muted" },
      lt("Nog geen land dat je herhaaldelijk met een ander verwisselde. Dit verschijnt na minstens twee keer."))]));
    paint();
    select(selected, true);
  }

  localize(host, build);
}
