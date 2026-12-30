import { areaName } from "../game/world.ts";
import { continents, regionIndex, themes, weakest, type Region } from "../game/locations.ts";
import { regionKey } from "../game/game.ts";
import { language, localize, locale, t } from "../i18n/i18n.ts";
import { listStorage, parentNames, readLists, searchIndex, searchLists, type List } from "../lists.ts";
import { favouritesKey } from "../settings/keys.ts";
import { continentOf, countriesIn, everywhere, knownChoice, myAreas, provinces, readFavourites, toggleFavourite } from "./choice.ts";
import "./style.css";

export function savedLists(): List[] {
  try { return readLists(localStorage.getItem(listStorage)).lists; } catch { return []; }
}

const continentKeys = Object.keys(continents).map(key => "K:" + key);
const languages = ["nl", "en", "de", "fr"];

const translated = (names: string[] | undefined) => names?.[languages.indexOf(language) + 1];

type Regions = Map<string, Region>;
// Regions abroad only have a name once the area index has been loaded.
function choiceName(key: string, regions?: Regions): string | undefined {
  if (!knownChoice(key)) return;
  const [type, a, b] = key.split(":");
  switch (type) {
    case "K": return t(continents[a as keyof typeof continents]);
    case "C": return areaName(a);
    case "P": return t(a);
    case "R": return translated(parentNames[b]) || b;
    case "NE": return translated(regions?.get(key)?.names) || regions?.get(key)?.names[0];
    case "L": return savedLists().find(list => list.id === key.slice(2))?.name;
    default: return t(key);
  }
}
// A region needs its country when it stands on its own.
export function choiceTitle(key: string, regions?: Regions) {
  const [type, a] = key.split(":");
  const own = type === "P" ? "NL" : type === "R" ? a : type === "NE" ? regions?.get(key)?.country : undefined;
  return [choiceName(key, regions), own && areaName(own)].filter(Boolean).join(" · ");
}

// A button that opens one window to walk down from continent to country to
// region. It keeps the choice in its value and fires change like a select.
export function mapChoice(button: HTMLButtonElement) {
  let regions: Regions | undefined;
  let loading: Promise<unknown> | undefined;
  function load() {
    return loading ??= regionIndex().then(rows => { regions = new Map(rows.map(row => [row.id, row])); })
      .catch(error => { loading = undefined; throw error; });
  }
  let favourites: string[] = [];
  const name = (key: string) => choiceName(key, regions);
  const fullName = (key: string) => choiceTitle(key, regions);
  localize(button, () => { button.textContent = fullName(button.value); });

  const dialog = document.createElement("dialog");
  dialog.className = "map-choice";
  dialog.setAttribute("aria-labelledby", "map-choice-title");
  document.body.append(dialog);
  // Selecting text may end on the backdrop. Only a press that starts there closes.
  let outside = false;
  dialog.onpointerdown = event => { outside = event.target === dialog; };
  dialog.onclick = event => { if (outside && event.target === dialog) dialog.close(); };

  function choose(key: string) {
    button.value = key;
    button.textContent = fullName(key);
    dialog.close();
    button.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function make<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = "") {
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = text;
    return element;
  }

  type Row = { key: string; title: string; note?: string; open?: string; star?: boolean; pending?: boolean };
  function list(rows: Row[]) {
    const root = make("ul");
    for (const { key, title, note, open, star = true, pending = false } of rows) {
      const row = make("li");
      const pick = make("button", "pick", title);
      pick.type = "button";
      pick.dataset.key = key;
      pick.disabled = pending;
      if (note) pick.append(make("small", "", note));
      if (open !== undefined) pick.classList.add("open");
      else if (key === button.value) pick.setAttribute("aria-current", "true");
      pick.onclick = () => open !== undefined ? show(open) : choose(key);
      row.append(pick);
      if (star && !pending) {
        const mark = make("button", "star");
        mark.type = "button";
        mark.dataset.star = key;
        mark.setAttribute("aria-label", t("Favoriet: {name}", { name: title }));
        mark.setAttribute("aria-pressed", String(favourites.includes(key)));
        mark.onclick = () => toggle(key);
        row.append(mark);
      }
      root.append(row);
    }
    return root;
  }
  function toggle(key: string) {
    // Start from storage: another tab may have changed the favourites.
    try { favourites = toggleFavourite(readFavourites(localStorage.getItem(favouritesKey)), key); }
    catch { favourites = toggleFavourite(favourites, key); }
    try {
      if (favourites.length) localStorage.setItem(favouritesKey, JSON.stringify(favourites));
      else localStorage.removeItem(favouritesKey);
    } catch { /* Session only. */ }
    // The rows stay put under the pointer. The favourites list follows on the next view.
    for (const mark of dialog.querySelectorAll<HTMLElement>("[data-star]"))
      mark.setAttribute("aria-pressed", String(favourites.includes(mark.dataset.star!)));
  }

  const sorted = (rows: Row[]) => rows.sort((a, b) => a.title.localeCompare(b.title, locale));
  const row = (key: string, extra: Partial<Row> = {}): Row => ({ key, title: name(key)!, ...extra });
  function regionsIn(code: string): Row[] {
    if (code === "NL") return provinces.map(p => row("P:" + p));
    const keys = new Set([...regions!.values()].filter(r => r.country === code).map(r => r.parent ? regionKey(r) : r.id));
    return [...keys].map(key => row(key));
  }

  function sections(path: string): [string, Row[]][] {
    const whole = { note: t("hele gebied") };
    if (path.startsWith("K:"))
      return [["", [row(path, whole), ...sorted(countriesIn(path).map(code => row("C:" + code, { open: "C:" + code })))]]];
    if (path.startsWith("C:")) return [["", [row(path, whole), ...sorted(regionsIn(path.slice(2)))]]];
    const lists = savedLists();
    const edit = row(myAreas, { title: t("Gebied maken of aanpassen"), star: false });
    if (path === myAreas) return [["", [...lists.map(item => row("L:" + item.id)), edit]]];
    // Regions abroad hold their place until the index brings their names.
    const pending = (key: string) => key.startsWith("NE:") && !regions && !!loading;
    const known = favourites.filter(key => pending(key) || name(key));
    return [
      [t("Favorieten"), known.map(key => pending(key) ? { key, title: t("Gebieden laden…"), pending: true }
        : row(key, { title: fullName(key) }))],
      [t("Gebied"), [row(everywhere), ...continentKeys.map(key => row(key, { open: key }))]],
      [t("Thema"), themes.map(key => row(key))],
      [t("Van jezelf"), [row(weakest), row(myAreas, { open: lists.length ? myAreas : undefined, star: false })]],
    ];
  }

  let index: Map<string, ReturnType<typeof searchIndex>> | undefined;
  let indexed = "";
  function searchable() {
    if (index && indexed === language) return index;
    index = new Map();
    indexed = language;
    const codes = languages.map(code => new Intl.DisplayNames([code], { type: "region" }));
    const add = (key: string, names: string[] = []) => index!.set(key, searchIndex(name(key)!, "", "", "", names));
    for (const key of continentKeys) add(key);
    const countries = continentKeys.flatMap(countriesIn);
    for (const code of countries) add("C:" + code, codes.map(names => names.of(code)!));
    for (const p of provinces) add("P:" + p, p === "Friesland" ? ["Fryslân"] : []);
    for (const region of regions!.values()) {
      if (region.parent) add(regionKey(region), parentNames[region.parent]);
      add(region.id, region.names);
    }
    for (const theme of themes) add(theme);
    return index;
  }

  let current = "";
  function show(path: string) {
    current = path;
    const crumbs = make("nav");
    crumbs.setAttribute("aria-label", t("Kaart"));
    const trail = path.startsWith("C:") ? ["", continentOf(path.slice(2)), path] : path ? ["", path] : [""];
    for (const step of trail) {
      const title = step ? name(step)! : t("Kaart kiezen");
      if (step === path) {
        const heading = make("h2", "", title);
        heading.id = "map-choice-title";
        crumbs.append(heading);
      } else {
        const back = make("button", "crumb", title);
        back.type = "button";
        back.onclick = () => show(step);
        crumbs.append(back);
      }
    }
    const close = make("button", "close", "×");
    close.type = "button";
    close.setAttribute("aria-label", t("Sluiten"));
    close.onclick = () => dialog.close();
    const head = make("header");
    head.append(crumbs, close);
    const search = make("input");
    search.type = "search";
    search.placeholder = t("Zoek werelddeel, land of streek");
    search.setAttribute("aria-label", search.placeholder);
    const body = make("div", "choices");
    const found = make("p", "found");
    found.setAttribute("role", "status");
    function browse() {
      if (path.startsWith("C:") && path !== "C:NL" && !regions) {
        body.textContent = t("Gebieden laden…");
        const waiting = () => current === path && search.isConnected && !search.value.trim();
        load().then(() => {
          if (!waiting()) return;
          browse();
          if (document.activeElement !== search) focus();
        }).catch(() => { if (waiting()) body.textContent = t("De gebieden konden niet laden."); });
        return;
      }
      body.replaceChildren();
      for (const [title, rows] of sections(path)) {
        if (!rows.length) continue;
        if (title) body.append(make("h3", "", title));
        body.append(list(rows));
      }
    }
    search.oninput = async () => {
      if (!search.value.trim()) { found.textContent = ""; return browse(); }
      try { await load(); } catch { body.textContent = t("De gebieden konden niet laden."); return; }
      if (!search.value.trim() || !search.isConnected) return;
      const hits = searchLists(searchable(), new Set(), search.value) ?? [];
      if (hits.length) body.replaceChildren(list(hits.map(key => row(key, { title: fullName(key) }))));
      else body.replaceChildren();
      found.textContent = hits.length ? t("Gevonden gebieden: {n}", { n: hits.length }) : t("Geen gebieden gevonden.");
      found.classList.toggle("quiet", !!hits.length);
    };
    dialog.replaceChildren(head, search, found, body);
    if (!path && !regions && favourites.some(key => key.startsWith("NE:"))) {
      const refresh = () => {
        if (current !== path || !search.isConnected || search.value) return;
        const { key, star } = (document.activeElement as HTMLElement | null)?.dataset ?? {};
        browse();
        const selector = star ? `[data-star="${CSS.escape(star)}"]` : key && `[data-key="${CSS.escape(key)}"]`;
        if (selector) body.querySelector<HTMLElement>(selector)?.focus();
      };
      load().then(refresh, refresh);
    }
    const focus = () => dialog.querySelector<HTMLElement>(".pick:enabled")?.focus();
    browse();
    dialog.scrollTop = 0;
    focus();
  }

  button.onclick = () => {
    try { favourites = readFavourites(localStorage.getItem(favouritesKey)); } catch { /* Keep this session's favourites. */ }
    dialog.showModal();
    show("");
  };
}
