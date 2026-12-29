import { locale, t, translateMarkup } from "./i18n.ts";
import { geoPath } from "d3-geo";
import type { Point } from "./game.ts";
import { outline, projection } from "./practice.ts";
import "./atlas.css";

type Visit = {
  title: string;
  actual?: Point;
  guess?: Point;
  year?: number;
  guessedYear?: number;
  km?: number;
  note?: string;
};
type Entry = Visit & {
  played: string;
  favorite: boolean;
  wishlist: boolean;
};

// Each round gets its own key, even when two tabs are playing at once.
const prefix = "somewhere.atlas.v1.";
const formatter = new Intl.DateTimeFormat(locale, {
  dateStyle: "medium",
  timeStyle: "short",
});

export function saveVisit(visit: Visit): void {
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
    !validPoint(entry.actual) || !validPoint(entry.guess) ||
    (entry.note !== undefined && typeof entry.note !== "string") ||
    [entry.km, entry.year, entry.guessedYear].some((n) => n !== undefined && !Number.isFinite(n))
  ) throw Error("Unreadable round");
  return entry;
}

export function openAtlas(root: HTMLElement): void {
  root.innerHTML = `
    <section class="travel-log">
      <h1>Mijn atlas</h1>
      <p>Je rondes blijven in deze browser op dit webadres.</p>
      <p class="log-status" role="status"></p>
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
            </div>
          </article>
        </div>
        <div>
          <select aria-label="Rondes tonen">
            <option value="all">Alle rondes</option>
            <option value="favorite">Favorieten</option>
            <option value="wishlist">Wil ik bezoeken</option>
            <option value="year">Op opnamejaar</option>
          </select>
          <p class="log-empty"></p>
          <ol></ol>
          <div class="log-actions">
            <button class="log-export">Exporteer alles (JSON)</button>
            <button class="log-clear">Wis atlas</button>
          </div>
        </div>
      </div>
    </section>`;
  translateMarkup(root);
  const find = <T extends HTMLElement = HTMLElement>(selector: string) =>
    root.querySelector<T>(".travel-log " + selector)!;
  const status = find(".log-status");
  const list = find("ol");
  const filter = find<HTMLSelectElement>("select");
  const marks = root.querySelector<SVGGElement>(".travel-log svg g")!;
  const download = find<HTMLButtonElement>(".log-export");
  const clear = find<HTMLButtonElement>(".log-clear");
  const visits = new Map<string, Entry>();
  const unreadable: string[] = [];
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
  function render(selected?: string) {
    const mode = filter.value;
    const rows = [...visits].filter(([, entry]) => {
      if (mode === "year") return entry.year !== undefined;
      if (mode === "favorite" || mode === "wishlist") return entry[mode];
      return true;
    });
    rows.sort(([, a], [, b]) => mode === "year"
      ? a.year! - b.year!
      : b.played.localeCompare(a.played));
    const active = rows.find(([key]) => key === selected) ?? rows[0];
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
      date.textContent = formatter.format(new Date(entry.played));
      button.textContent = (entry.favorite ? "★ " : "") +
        (mode === "year" ? entry.year + " · " : "") + t(entry.title);
      button.append(date);
      button.setAttribute("aria-current", String(key === active[0]));
      button.onclick = () => {
        render(key);
        find("ol [aria-current=true]").focus({ preventScroll: true });
      };
      row.append(button);
      list.append(row);
      if (entry.actual && key !== active[0]) {
        const marker = dot(entry.actual, "other", 6);
        marker.addEventListener("click", () => {
          render(key);
          find("ol [aria-current=true]").scrollIntoView({ block: "nearest" });
        });
      }
    }
    if (!active) return;
    const [key, entry] = active;
    const { actual, guess, km, year, guessedYear } = entry;
    if (actual && guess) {
      const line = document.createElementNS(marks.namespaceURI!, "path");
      line.setAttribute("d", path({ type: "LineString", coordinates: [
        [guess.lng, guess.lat], [actual.lng, actual.lat],
      ] }) ?? "");
      marks.append(line);
    }
    if (guess) dot(guess, "guess", 10);
    if (actual) dot(actual, "start", 7);
    find("h2").textContent = t(entry.title);
    find(".log-result").textContent = [
      km !== undefined && t("{km} km ernaast", { km: km.toLocaleString(locale, { maximumFractionDigits: 1 }) }),
      year !== undefined && t("Opname") + " " + year,
      guessedYear !== undefined && t("Jouw gok") + " " + guessedYear,
    ].filter(Boolean).join(" · ");
    find(".log-note").textContent = entry.guessedYear !== undefined ? t(entry.note ?? "") : entry.note ?? "";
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
  clear.onclick = () => {
    if (!confirm(t("Alle rondes, ook onleesbare, en favorieten uit deze atlas definitief wissen?"))) return;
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
  render();
}
