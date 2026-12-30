import { placeOf, readRounds, visitTitle, type Entry } from "../atlas.ts";
import { label as formatLabel } from "../formats/labels.ts";
import { nearestPlace } from "../game/game.ts";
import { worldAreas } from "../game/locations.ts";
import { areaName, directions } from "../game/world.ts";
import { distanceText, locale, localize, regionName, t, translatedText } from "../i18n/i18n.ts";
import { myAreas } from "../map-choice/choice.ts";
import { choiceTitle } from "../map-choice/index.ts";
import { scoreLabel } from "../score.ts";
import { label as settingLabel } from "../settings/labels.ts";
import { budgetLeft, groupGames, kinds, missed, sortGames, streetViewLink, type Game, type GameInfo, type Order } from "./games.ts";
import "./style.css";

const batch = 25;
const kindNames: Record<Game<Entry>["kind"], () => string> = {
  solo: () => t("Waar ben ik?"), daily: () => t("De plek van vandaag"), shared: () => t("Gedeelde reis"),
  streak: () => t("Landenreeks"), group: () => t("Samen spelen"), earlier: () => t("Eerdere ronde"),
};
const levelNames = { mixed: () => t("Gemengd"), easy: () => t("Makkelijk · stad"), hard: () => t("Moeilijk · buitengebied") };
const styleNames = {
  versus: () => t("Tegen elkaar"), coop: () => t("Samen ontdekken"), bullseye: () => t("Bullseye · Samen zoeken"), teams: () => t("Twee teams"),
};
const number = (value: number, digits = 0) => value.toLocaleString(locale, { maximumFractionDigits: digits });

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function mapTitle({ map, mapName }: GameInfo) {
  if (!map) return "";
  // Regions abroad need the area index and saved areas may have changed since.
  return (/^(NE|L):/.test(map) || map === myAreas) && mapName ? mapName : choiceTitle(map) || mapName || map;
}

function settings(game: Game<Entry>): [name: string, value: string][] {
  const { info } = game;
  if (!info) return [];
  const left = budgetLeft(game);
  const verdict = left === undefined ? "" : " · " + (left === null ? formatLabel("failed")
    : formatLabel(left < 0 ? "over" : "remaining") + " " + distanceText(Math.abs(left)));
  // Level and movement can change when a streak continues after an interruption.
  const each = (name: (info: GameInfo) => string | undefined) =>
    [...new Set(game.rounds.map(round => name(round.game!)))].filter(Boolean).join(" → ");
  const rows: [string, string | undefined][] = [
    [t("Kaart"), mapTitle(info)],
    [t("Niveau"), each(({ level }) => level && levelNames[level]())],
    [t("Rondes"), info.rounds?.toLocaleString(locale)],
    [t("Rondkijken"), each(({ movement }) => movement && settingLabel(movement))],
    [formatLabel("mode"), info.style ? styleNames[info.style]() : info.format && formatLabel(info.format)],
    [t("Verkenning om de beurt"), info.relay ? info.relay + " s" : ""],
    [formatLabel("timer"), info.timer ? info.timer + " s" : ""],
    [formatLabel("budget"), info.budget ? number(info.budget) + " km" + verdict : ""],
  ];
  return rows.filter((row): row is [string, string] => !!row[1]);
}

// Built from the catalogue on this device, without a lookup at Google.
function describe(entry: Entry) {
  const parts = [entry.clue && t(entry.clue), regionName(entry.regionNames) ?? (entry.province && t(entry.province))];
  const start = placeOf(entry);
  if (start) {
    const { area, km, direction } = nearestPlace(start, worldAreas);
    // World titles already name the country.
    const place = area.title + (entry.world ? "" : " (" + areaName(area.country) + ")");
    parts.push(km < 1.5 ? t("vlak bij {place}", { place })
      : t("{km} km {direction} van {place}", { km: number(Math.round(km)), direction: directions[direction](), place }));
  }
  const text = parts.filter(Boolean).join(" · ");
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
}

function result(entry: Entry) {
  if (entry.correct !== undefined) return t(entry.correct ? "Goed geraden" : "Fout geraden")
    + (!entry.correct && entry.answer ? " · " + t("Jouw gok") + ": " + areaName(entry.answer) : "");
  if (missed(entry)) return t("Geen gok · 0 punten");
  return [scoreLabel(entry.km!, entry.hints ?? 0, false, entry.steps, entry.jumpCost, entry.game?.halfScore), t("{distance} ernaast", { distance: distanceText(entry.km!) }),
    entry.stages && formatLabel("zoom") + " " + entry.stages.join("/")].filter(Boolean).join(" · ");
}

function rounds(game: Game<Entry>) {
  const list = make("ol", "score-rounds");
  for (const entry of game.rounds) {
    const row = make("li");
    if (entry.game) row.value = entry.game.round;
    const title = visitTitle(entry);
    row.append(make("strong", "", title), make("p", "", result(entry)));
    const description = describe(entry);
    if (description) row.append(make("p", "score-description", description));
    const start = placeOf(entry);
    if (start) {
      const place = make("p", "score-place");
      const link = make("a", "", t("Bekijk in Street View") + " ↗");
      link.href = streetViewLink(start, entry.pano);
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.setAttribute("aria-label", t("Bekijk in Street View: {place} (nieuw tabblad)", { place: title }));
      place.append(make("code", "", entry.actual ? start.lat.toFixed(5) + ", " + start.lng.toFixed(5)
        // A point near the start, so do not suggest more precision.
        : "≈ " + start.lat.toFixed(2) + ", " + start.lng.toFixed(2)), link);
      row.append(place);
    }
    list.append(row);
  }
  return list;
}

export function openScores(root: HTMLElement): void {
  const section = make("section", "travel-log scoreboard");
  const heading = make("h1"), intro = make("p"), status = make("p", "log-status"), empty = make("p", "log-empty");
  translatedText(heading, () => t("Scorebord"));
  translatedText(intro, () => t("Open een spel om je rondes en de bezochte plekken terug te zien. Alles blijft in deze browser."));
  status.setAttribute("role", "status");
  const list = make("ol", "score-games"), more = make("button", "score-more");
  more.type = "button";

  const { entries, unreadable, blocked } = readRounds();
  const games = groupGames(entries);
  localize(status, () => {
    status.textContent = blocked ? t("Deze browser blokkeert lokale opslag.")
      : unreadable ? t("Onleesbare rondes ontbreken in dit overzicht.") : "";
  });

  const tools = make("div", "score-tools");
  function choice(name: () => string, options: [value: string, title: () => string][]) {
    const field = make("label"), caption = make("span"), select = make("select");
    translatedText(caption, name);
    for (const [value, title] of options) {
      const option = new Option("", value);
      translatedText(option, title);
      select.add(option);
    }
    select.onchange = () => { shown = batch; render(); };
    field.append(caption, select);
    tools.append(field);
    return select;
  }
  const present = [...kinds, "earlier" as const].filter(kind => games.some(game => game.kind === kind));
  const kind = choice(() => t("Spel"), [["", () => t("Alle spellen")], ...present.map((key): [string, () => string] => [key, kindNames[key]])]);
  const order = choice(() => t("Volgorde"), [["newest", () => t("Nieuwste eerst")], ["best", () => t("Beste score eerst")]]);
  tools.hidden = !games.length;

  let shown = batch;
  const open = new Set<string>();
  function item(game: Game<Entry>, dates: Intl.DateTimeFormat) {
    const row = make("li"), details = make("details"), summary = make("summary");
    const total = make("span", "score-total"), about = make("span", "score-about");
    total.append(make("b", "", number(game.score)), make("small", "", game.max === undefined
      ? t(game.score === 1 ? "land geraden" : "landen geraden") : t("van {max} punten", { max: number(game.max) })));
    const rows = settings(game);
    const map = game.info && mapTitle(game.info);
    about.append(make("strong", "", kindNames[game.kind]() + (map ? " · " + map : "")),
      make("small", "", [dates.format(new Date(game.played)),
        // The map and the rounds have their own place. A bare number says too little.
        ...rows.filter(([name]) => ![t("Kaart"), t("Rondes")].includes(name))
          .map(([name, value]) => /^\d/.test(value) ? name + " " + value : value),
        game.finished ? game.info?.rounds && t(game.info.rounds === 1 ? "1 ronde" : "{n} rondes", { n: game.info.rounds })
          : game.info?.rounds ? t("{played} van {n} rondes gespeeld", { played: game.rounds.length, n: game.info.rounds })
            : t("Reeks niet afgemaakt"),
      ].filter(Boolean).join(" · ")));
    summary.append(total, about);
    details.append(summary);
    const fill = () => {
      if (details.children.length > 1) return;
      if (rows.length) {
        const table = make("dl", "score-settings");
        for (const [name, value] of rows) {
          const pair = make("div");
          pair.append(make("dt", "", name), make("dd", "", value));
          table.append(pair);
        }
        details.append(table);
      } else details.append(make("p", "", t("Van deze ronde zijn de instellingen niet bewaard.")));
      details.append(rounds(game));
    };
    if (open.has(game.id)) {
      details.open = true;
      fill();
    }
    details.ontoggle = () => {
      if (details.open) {
        open.add(game.id);
        fill();
      } else open.delete(game.id);
    };
    row.append(details);
    return row;
  }
  function render() {
    const rows = sortGames(games.filter(game => !kind.value || game.kind === kind.value), order.value as Order);
    const dates = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
    list.replaceChildren(...rows.slice(0, shown).map(game => item(game, dates)));
    empty.textContent = rows.length ? "" : t("Speel je eerste Street View-ronde om je scorebord te vullen.");
    more.hidden = rows.length <= shown;
    more.textContent = t("Meer spellen tonen");
  }
  more.onclick = () => {
    const first = shown;
    shown += batch;
    render();
    list.children[first].querySelector("summary")!.focus();
  };
  section.append(heading, intro, status, tools, empty, list, more);
  root.replaceChildren(section);
  localize(list, render);
}
