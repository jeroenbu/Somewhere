import { explainChoice } from "./choice-help.ts";
import { clearStartHistory } from "./panorama.ts";
import { atlasPrefix as prefix } from "./settings/keys.ts";
import { placeKey } from "./learning/analysis.ts";
import { lt } from "./learning/text.ts";
import { clearSelectionHistory, worldTitle } from "./game/world.ts";
import { distanceText, locale, localize, t, translateMarkup } from "./i18n/i18n.ts";
import { geoPath } from "d3-geo";
import { scoreLabel } from "./score.ts";
import { progress, type Point } from "./game/game.ts";
import { outline, projection } from "./practice.ts";
import { details, missed, type RoundDetails } from "./scores/games.ts";
import "./atlas.css";

type Visit = RoundDetails & {
  title: string;
  world?: { place: string; country: string };
  // Our own point near the start. Google does not allow keeping the coordinates of its panorama.
  near?: Point;
  // Rounds from before that rule still have the exact start.
  actual?: Point;
  guess?: Point;
  photo?: boolean;
  individual?: boolean;
  hints?: number;
  steps?: number;
  jumpCost?: number;
  meta?: boolean;
  // Retain legacy entries and exports without displaying old year guesses.
  year?: number;
  guessedYear?: number;
  km?: number;
  note?: string;
};
export type Entry = Visit & {
  played: string;
  favorite: boolean;
  wishlist: boolean;
};

// Each round gets its own key, even when two tabs are playing at once.
const formatter = () => new Intl.DateTimeFormat(locale, {
  dateStyle: "medium",
  timeStyle: "short",
});

export const placeOf = (entry: Pick<Visit, "actual" | "near">) => entry.actual ?? entry.near;

export function saveVisit(visit: Omit<Visit, "actual">): void {
  const entry: Entry = {
    ...visit,
    played: new Date().toISOString(),
    favorite: false,
    wishlist: false,
  };
  try {
    localStorage.setItem(prefix + crypto.randomUUID(), JSON.stringify(entry));
  } catch {
    // Storage failures must not interrupt play.
    const warning = document.createElement("p");
    warning.setAttribute("role", "status");
    warning.className = "log-warning";
    warning.textContent = t("Ronde niet bewaard. Controleer je browseropslag.");
    document.querySelector(".log-warning")?.remove();
    document.body.append(warning);
    setTimeout(() => warning.remove(), 6000);
  }
}

function validPoint(point?: Point) {
  return point === undefined || (point && Number.isFinite(point.lat) &&
    Number.isFinite(point.lng) && Math.abs(point.lat) <= 90 && Math.abs(point.lng) <= 180);
}

function readEntry(key: string): Entry {
  const entry = JSON.parse(localStorage.getItem(key)!) as Entry;
  if (
    typeof entry?.title !== "string" ||
    typeof entry.played !== "string" || !Number.isFinite(Date.parse(entry.played)) ||
    !validPoint(entry.actual) || !validPoint(entry.near) || !validPoint(entry.guess) ||
    (entry.note !== undefined && typeof entry.note !== "string") ||
    [entry.km, entry.year, entry.guessedYear].some((n) => n !== undefined && !Number.isFinite(n))
  ) throw Error("Unreadable round");
  // Damaged scoreboard details do not cost the player the round itself.
  for (const [key, check] of Object.entries(details) as [keyof RoundDetails, (item: unknown) => boolean][])
    if (entry[key] !== undefined && !check(entry[key])) delete entry[key];
  for (const key of ["hints", "steps", "jumpCost"] as const)
    if (entry[key] !== undefined && !(Number.isSafeInteger(entry[key]) && entry[key] >= 0)) delete entry[key];
  return entry;
}

export function readRounds() {
  const entries: Entry[] = [];
  let unreadable = 0, blocked = false;
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue;
      try { entries.push(readEntry(key)); } catch { unreadable++; }
    }
  } catch { blocked = true; }
  return { entries, unreadable, blocked };
}

export function visitTitle(entry: Entry) {
  const world = entry.world;
  return world && typeof world.place === "string" && /^[A-Z]{2}$/.test(world.country)
    ? worldTitle({ title: world.place, country: world.country }) : t(entry.title);
}

// Seed the first regional draw after upgrading from versions without start history.
export function previousVisits() {
  return readRounds().entries.sort((a, b) => b.played.localeCompare(a.played)).map(entry => entry.title);
}

export function openAtlas(root: HTMLElement): void {
  root.innerHTML = `
    <section class="travel-log">
      <h1>Mijn atlas</h1>
      <p>Je rondes blijven in deze browser op dit webadres.</p>
      <div class="log-tabs" role="tablist"></div>
      <p class="log-status" role="status"></p>
      <div class="log-rounds" role="tabpanel">
      <section class="log-progress" hidden>
        <strong>Mijn vooruitgang</strong>
        <p></p><p></p>
        <small>Alleen individuele Street View-rondes. Hints kosten geen punten.</small>
      </section>
      <div class="log-grid">
        <div>
          <svg viewBox="0 0 720 360" aria-label="Wereldkaart met je ontdekkingen">
            <path d="${outline}" fill="#fff5da" stroke="#90a99e" stroke-width=".6"/>
            <g></g>
          </svg>
          <div class="log-key">Startgebied <span>Jouw gok</span> <span>Andere rondes</span></div>
          <article aria-live="polite">
            <h2></h2>
            <p class="log-result"></p>
            <p class="log-note"></p>
            <div class="log-actions">
              <button data-flag="favorite">★ Favoriet</button>
              <button data-flag="wishlist">Wil ik bezoeken</button>
              <button class="log-journal" hidden></button>
            </div>
          </article>
        </div>
        <div>
          <select aria-label="Rondes tonen">
            <option value="all">Alle rondes</option>
            <option value="favorite">Favorieten</option>
            <option value="wishlist">Wil ik bezoeken</option>
          </select>
          <p class="log-empty"></p>
          <ol></ol>
          <div class="log-actions">
            <button class="log-export">Exporteer alles (JSON)</button>
            <button class="log-clear">Wis atlas</button>
            <button class="log-reset">Wis startgeschiedenis</button>
          </div>
          <small>De atlas en de startgeschiedenis worden apart gewist. Zonder startgeschiedenis kunnen plekken eerder terugkomen.</small>
        </div>
      </div>
      </div>
      <div class="learn-host" role="tabpanel" hidden></div>
    </section>`;
  translateMarkup(root);
  const find = <T extends HTMLElement = HTMLElement>(selector: string) =>
    root.querySelector<T>(".travel-log " + selector)!;
  const status = find(".log-status");
  const list = find("ol");
  const filter = find<HTMLSelectElement>("select");
  explainChoice(filter, "filter");
  const marks = root.querySelector<SVGGElement>(".travel-log svg g")!;
  const download = find<HTMLButtonElement>(".log-export");
  const clear = find<HTMLButtonElement>(".log-clear");
  const visits = new Map<string, Entry>();
  const unreadable: string[] = [];
  const journalButton = find<HTMLButtonElement>(".log-journal");
  localize(journalButton, () => { journalButton.textContent = lt("Open in dagboek"); });
  // The learning views load on first use, so the round list stays light.
  const views = [["rounds", "Rondes"], ["map", "Landenkaart"], ["journal", "Dagboek"], ["quiz", "Quiz"]] as const;
  const tabs = find(".log-tabs");
  const buttons = views.map(([view, label]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("role", "tab");
    button.dataset.view = view;
    localize(button, () => { button.textContent = label === "Rondes" ? t(label) : lt(label); });
    return button;
  });
  tabs.append(...buttons);
  let current = "rounds";
  async function show(view: string, focus?: string) {
    current = view;
    for (const button of buttons) {
      const on = button.dataset.view === view;
      button.setAttribute("aria-selected", String(on));
      button.tabIndex = on ? 0 : -1;
    }
    find(".log-rounds").hidden = view !== "rounds";
    const host = find(".learn-host");
    host.hidden = view === "rounds";
    if (view === "rounds") return;
    host.replaceChildren();
    try {
      const { openLearning, prepareAtlas } = await import("./learning/panel.ts");
      await prepareAtlas();
      if (current === view) openLearning(host, view as "map" | "journal" | "quiz", focus);
    } catch {
      if (current === view) status.textContent = lt("Dit onderdeel kon niet laden. Probeer het opnieuw.");
    }
  }
  for (const [index, button] of buttons.entries()) {
    button.onclick = () => void show(button.dataset.view!);
    button.onkeydown = event => {
      const step = { ArrowRight: 1, ArrowLeft: -1, Home: -index, End: buttons.length - 1 - index }[event.key];
      if (step === undefined) return;
      event.preventDefault();
      const next = buttons[(index + step + buttons.length) % buttons.length];
      next.focus();
      void show(next.dataset.view!);
    };
  }
  void show("rounds");
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue;
      try {
        visits.set(key, readEntry(key));
      } catch {
        unreadable.push(key);
        status.textContent = t("Onleesbare rondes ontbreken in het overzicht en de export.");
      }
    }
  } catch {
    status.textContent = t("Deze browser blokkeert lokale opslag.");
  }
  const path = geoPath(projection);
  const flags = ["favorite", "wishlist"] as const;
  let shown: string | undefined;
  function render(selected?: string) {
    const dates = formatter();
    const trend = progress([...visits.values()].sort((a, b) => b.played.localeCompare(a.played))
      .flatMap(row => row.individual === true && row.km !== undefined && row.km >= 0
        && Number.isSafeInteger(row.hints) && row.hints! >= 0 ? [{ km: row.km, hints: row.hints!, steps: row.steps, jumpCost: row.jumpCost, halfScore: row.game?.halfScore }] : []));
    const panel = find(".log-progress");
    panel.hidden = !trend;
    if (trend) {
      const [recent, previous] = panel.querySelectorAll("p");
      const summary = (sample: typeof trend.recent) => t("Gemiddeld {points} punten · {hints} hints", {
        points: sample.score.toLocaleString(locale), hints: sample.hints.toLocaleString(locale, { maximumFractionDigits: 1 }),
      });
      recent.textContent = t("Laatste {n}", { n: trend.size }) + " · " + summary(trend.recent);
      previous.textContent = trend.previous
        ? t("Vorige {n}", { n: trend.size }) + " · " + summary(trend.previous) : "";
    }
    const mode = filter.value;
    const rows = [...visits].filter(([, entry]) => {
      if (mode === "favorite" || mode === "wishlist") return entry[mode];
      return true;
    });
    rows.sort(([, a], [, b]) => b.played.localeCompare(a.played));
    const active = rows.find(([key]) => key === selected) ?? rows[0];
    shown = active?.[0];
    list.replaceChildren();
    marks.replaceChildren();
    find("article").hidden = !active;
    download.disabled = !visits.size;
    clear.disabled = !visits.size && !unreadable.length;
    find(".log-empty").textContent = rows.length ? "" : visits.size
      ? t("Geen rondes in deze selectie.")
      : t("Speel je eerste ronde om je atlas te vullen.");
    function dot(point: Point, style: string, radius: number) {
      const [x, y] = projection([point.lng, point.lat])!;
      const circle = document.createElementNS(marks.namespaceURI!, "circle");
      circle.setAttribute("class", style);
      circle.setAttribute("cx", String(x));
      circle.setAttribute("cy", String(y));
      circle.setAttribute("r", String(radius));
      marks.append(circle);
      return circle;
    }
    for (const [key, entry] of rows) {
      const row = document.createElement("li");
      const button = document.createElement("button");
      const date = document.createElement("small");
      date.textContent = dates.format(new Date(entry.played));
      button.textContent = (entry.favorite ? "★ " : "") +
        visitTitle(entry);
      button.append(date);
      button.setAttribute("aria-current", String(key === active[0]));
      button.onclick = () => {
        render(key);
        find("ol [aria-current=true]").focus({ preventScroll: true });
      };
      row.append(button);
      list.append(row);
      const place = placeOf(entry);
      if (place && key !== active[0]) {
        const marker = dot(place, "other", 6);
        marker.addEventListener("click", () => {
          render(key);
          find("ol [aria-current=true]").scrollIntoView({ block: "nearest" });
        });
      }
    }
    if (!active) return;
    const [key, entry] = active;
    const { guess, km } = entry;
    const place = placeOf(entry);
    if (place && guess) {
      const line = document.createElementNS(marks.namespaceURI!, "path");
      line.setAttribute("d", path({ type: "LineString", coordinates: [
        [guess.lng, guess.lat], [place.lng, place.lat],
      ] }) ?? "");
      marks.append(line);
    }
    if (guess) dot(guess, "guess", 10);
    if (place) dot(place, "start", 7);
    find("h2").textContent = visitTitle(entry);
    journalButton.hidden = entry.individual !== true;
    journalButton.onclick = () => {
      const world = entry.world;
      const valid = world && typeof world.place === "string" && /^[A-Z]{2}$/.test(world.country);
      buttons[2].focus();
      void show("journal", placeKey({ title: entry.title, place: valid ? world.place : undefined, country: valid ? world.country : undefined }));
    };
    find(".log-result").textContent = [
      entry.correct !== undefined && t(entry.correct ? "Goed geraden" : "Fout geraden"),
      missed(entry) && t("Geen gok · 0 punten"),
      km !== undefined && entry.hints !== undefined && scoreLabel(km, entry.hints, !!entry.meta, entry.steps, entry.jumpCost, entry.game?.halfScore),
      km !== undefined && t("{distance} ernaast", { distance: distanceText(km) }),
    ].filter(Boolean).join(" · ");
    find(".log-note").textContent = entry.guessedYear !== undefined || entry.photo ? t(entry.note ?? "") : entry.note ?? "";
    for (const flag of flags) {
      const toggle = find(`[data-flag="${flag}"]`);
      toggle.setAttribute("aria-pressed", String(entry[flag]));
      toggle.onclick = () => {
        try {
          const updated = readEntry(key);
          updated[flag] = !updated[flag];
          localStorage.setItem(key, JSON.stringify(updated));
          visits.set(key, updated);
          render(key);
        } catch {
          status.textContent = t("Wijziging niet opgeslagen. Open je atlas opnieuw.");
        }
      };
    }
  }
  download.onclick = () => {
    const data = JSON.stringify([...visits.values()], null, 2);
    const a = document.createElement("a");
    a.download = "somewhere-atlas.json";
    a.href = URL.createObjectURL(new Blob([data], { type: "application/json" }));
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  find(".log-reset").onclick = () => {
    if (!confirm(t("Recente startplekken en gebiedskeuzes wissen? Je atlas en eigen gebieden blijven bewaard."))) return;
    try {
      clearSelectionHistory();
      if (!clearStartHistory()) throw Error();
      status.textContent = t("Startgeschiedenis gewist.");
    } catch { status.textContent = t("Niet alle startplekken konden worden gewist."); }
  };
  clear.onclick = () => {
    if (!confirm(t("Alle rondes, ook onleesbare, en favorieten uit deze atlas definitief wissen? Je scorebord wordt dan ook leeg."))) return;
    try {
      for (const key of unreadable) localStorage.removeItem(key);
      unreadable.length = 0;
      for (const key of visits.keys()) {
        localStorage.removeItem(key);
        visits.delete(key);
      }
      status.textContent = t("Atlas gewist.");
    } catch {
      status.textContent = t("Niet alle rondes konden worden gewist.");
    }
    filter.value = "all";
    render();
  };
  filter.onchange = () => render();
  localize(find(".log-rounds"), () => render(shown));
}
