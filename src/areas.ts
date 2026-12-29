import { explainChoice } from "./choice-help.ts";
import { separationMetres, cityKey, regionKey, selectAreas, type Difficulty } from "./game/game.ts";
import { areaName } from "./game/world.ts";
import { loadSelection, listCatalogue } from "./game/locations.ts";
import { language, localize, t, translateMarkup } from "./i18n/i18n.ts";
import { listStorage, readLists, updateLists, searchIndex, searchLists, type List } from "./lists.ts";
import "./areas.css";

export async function areaLists(root: HTMLElement, difficulty: HTMLSelectElement, rounds: HTMLSelectElement, manage = false) {
  const catalogue = await listCatalogue();
  const map = document.querySelector<HTMLSelectElement>("#region")!;
  const options = new Map<string, ReturnType<typeof searchIndex> & {
    type: string; title: string; context: string; country: string; names?: string[];
  }>();
  const aliases = new Map([["Friesland", "Fryslân"], ["'s-Gravenhage", "Den Haag"], ["'s-Hertogenbosch", "Den Bosch"]]);
  const countries = ["nl", "en", "de", "fr"].map(locale => new Intl.DisplayNames([locale], { type: "region" }));
  function add(key: string, type: string, title: string, context = "", country = "NL", names?: string[]) {
    if (!options.has(key)) options.set(key, { type, title, context, country, names,
      ...searchIndex(title, context, country, aliases.get(title), names) });
  }
  function addCountry(country: string) {
    const names = countries.map(c => c.of(country)!);
    add("C:" + country, "Land", names[0], "", country, [names[0], ...names]);
  }
  addCountry("NL");
  for (const p of catalogue.neighbourhoods) {
    add("P:" + p.province, "Provincie", p.province);
    add("M:" + p.municipality, "Gemeente", p.municipality, p.province);
    add(p.code, "Buurt", p.neighbourhood, p.municipality + " · " + p.province);
  }

  for (const p of catalogue.localities) {
    add(p.id, "Woonplaats", p.name, p.municipality + " · " + p.province);
  }
  const parents: Record<string, string[]> = {
    Toscana: ["Toscana", "Toscane", "Tuscany", "Toskana", "Toscane"],
    Bretagne: ["Bretagne", "Bretagne", "Brittany", "Bretagne", "Bretagne"],
    Flemish: ["Flemish", "Vlaanderen", "Flanders", "Flandern", "Flandre"],
    Walloon: ["Walloon", "Wallonië", "Wallonia", "Wallonien", "Wallonie"],
  };
  const antwerp = ["Antwerp", "Antwerpen", "Antwerp", "Antwerpen", "Anvers"];
  aliases.set("Paris", "Parijs");
  aliases.set("London", "Londen Londres");
  aliases.set("Florence", "Firenze");
  for (const r of catalogue.regions) {
    addCountry(r.country);
    if (r.parent) add(regionKey(r), "Regio", r.parent, "", r.country, parents[r.parent]);
    add(r.id, r.country === "BE" ? "Provincie" : "Deelgebied", r.names[0], r.parent ?? "", r.country, r.names);
    for (const id of r.ids) {
      const area = catalogue.worldAreas[id];
      if (area.kind === "city" || area.kind === "town")
        add(cityKey(area), "Plaats · 3 km", area.title, r.names[0], r.country, area.title === "Antwerp" ? antwerp : undefined);
    }
  }

  root.innerHTML = `<label>Mijn gebieden<select class="saved"></select></label>
    <small class="storage-warning" role="alert"></small>
    <details><summary>Gebieden kiezen</summary>
      <input class="search" type="search" placeholder="Zoek land, regio, gemeente, plaats of buurt" aria-label="Zoek land, regio, gemeente, plaats of buurt">
      <div class="matches"></div><div class="chosen"></div>
      <input class="list-name" maxlength="60" placeholder="Naam van de lijst" aria-label="Naam van de lijst">
      <div class="list-actions">
        <button class="save">Opslaan</button><button class="clear">Heel Nederland</button>
        <button class="remove">Lijst verwijderen</button>
      </div>
      <small role="status"></small>
    </details>
    <small class="coverage" aria-live="polite"></small>`;
  translateMarkup(root);
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const saved = find<HTMLSelectElement>(".saved");
  explainChoice(saved, "areas");
  const search = find<HTMLInputElement>(".search");
  const name = find<HTMLInputElement>(".list-name");
  const save = find<HTMLButtonElement>(".save");
  const remove = find<HTMLButtonElement>(".remove");
  const chosen = new Set<string>();
  let lists: List[] = [];
  let active = "";
  let message = "";
  let dirty = false;
  let blocked = false;
  let partial = false;
  function load() {
    const snapshot = readLists(localStorage.getItem(listStorage));
    partial = snapshot.lists.length !== snapshot.rows.length;
    return snapshot;
  }
  try {
    lists = load().lists;
  } catch { blocked = true; }

  const level = () => difficulty.value as Difficulty;
  const empty = () => !chosen.size && map.value === "Mijn gebieden";
  async function pool() {
    if (empty()) return [];
    return loadSelection(chosen, level());
  }
  function coverage() {
    if (manage) return;
    // Show exact counts without downloading road geometry while editing a list.
    const count = empty() ? 0 : selectAreas(catalogue, chosen, level())
      .reduce((n, area) => n + (area.roadGroup?.count ?? 1), 0);
    const label = find(".coverage");
    label.textContent = count === 1 ? t("1 startgebied op dit niveau") : t("{n} startgebieden op dit niveau", { n: count });
    if (!count) label.textContent += " · " + t("Kies een ander niveau of voeg gebieden toe.");
    else if (count < Number(rounds.value)) label.textContent += " · " +
      t("Gebieden kunnen terugkomen. Startplekken liggen minstens {n} m uit elkaar.", { n: separationMetres });
    label.classList.toggle("short", !count);
  }
  function item(key: string, selected: boolean) {
    const record = options.get(key);
    const button = document.createElement("button");
    button.dataset.key = key;
    const index = ["nl", "en", "de", "fr"].indexOf(language) + 1;
    if (record) {
      const title = record.names?.[index] || record.title;
      const context = parents[record.context]?.[index] || record.context;
      button.textContent = (selected ? "− " : "+ ") + title + " · " + t(record.type)
        + (context ? " · " + context : "")
        + (record.type === "Land" ? "" : " · " + areaName(record.country));
    } else {
      button.className = "unavailable";
      button.textContent = "− " + t("Gebied niet beschikbaar") + " · " + key;
    }
    button.onclick = () => {
      if (selected) chosen.delete(key);
      else chosen.add(key);
      map.value = "Mijn gebieden";
      dirty = true;
      message = "";
      search.value = "";
      render();
      search.focus();
    };
    return button;
  }
  function matches() {
    const result = find(".matches");
    result.replaceChildren();
    const hits = searchLists(options, chosen, search.value);
    if (!hits) return;
    for (const key of hits) result.append(item(key, false));
    if (!hits.length) result.textContent = t("Geen gebieden gevonden.");
  }
  function updateSave() {
    save.disabled = blocked || !chosen.size || !name.value.trim();
  }
  function render() {
    saved.replaceChildren(new Option(t(manage || map.value === "Mijn gebieden" ? "Nieuwe lijst" : "Heel Nederland"), ""));
    for (const list of lists) saved.add(new Option(list.name, list.id));
    if (dirty) saved.add(new Option(t("Niet opgeslagen"), "draft"));
    saved.value = dirty ? "draft" : active;
    find(".storage-warning").textContent = blocked ? t("Lijsten onleesbaar. Opslaan en verwijderen zijn uitgeschakeld.")
      : partial ? t("Sommige lijsten zijn onleesbaar en blijven bewaard.") : "";
    remove.hidden = !active;
    remove.disabled = blocked;
    find(".chosen").replaceChildren(...[...chosen].map(key => item(key, true)));
    find("[role=status]").textContent = t(message);
    updateSave();
    matches();
    coverage();
  }
  function choose(id: string) {
    const list = lists.find(row => row.id === id);
    if (list) map.value = "Mijn gebieden";
    active = list?.id ?? "";
    chosen.clear();
    list?.keys.forEach(key => chosen.add(key));
    name.value = list?.name ?? "";
    search.value = message = "";
    dirty = false;
    render();
  }
  async function store(replacement?: List) {
    if (blocked || root.inert) return;
    const original = lists.find(row => row.id === active);
    function write() {
      // Re-read inside the lock. Other tabs can edit unrelated lists freely.
      const latest = load();
      const rows = updateLists(latest, original, replacement);
      if (rows === "duplicate") {
        lists = latest.lists;
        message = "Deze naam bestaat al.";
        return;
      }
      if (rows === "conflict") {
        lists = latest.lists;
        active = "";
        dirty = true;
        message = "Deze lijst is elders gewijzigd. Kies de lijst opnieuw of sla je wijzigingen onder een andere naam op.";
        return;
      }
      const raw = JSON.stringify(rows);
      localStorage.setItem(listStorage, raw);
      lists = readLists(raw).lists;
      choose(replacement?.id ?? "");
      message = replacement ? "Lijst opgeslagen." : "Lijst verwijderd.";
    }
    root.inert = true;
    try {
      if (navigator.locks) await navigator.locks.request(listStorage, write);
      else write();
    } catch {
      message = "Lijsten niet beschikbaar. Je kunt wel spelen.";
      try { load(); } catch { blocked = true; }
    } finally {
      root.inert = false;
    }
    render();
  }
  search.oninput = matches;
  saved.onchange = () => choose(saved.value);
  name.oninput = () => {
    find("[role=status]").textContent = message = "";
    updateSave();
  };
  save.onclick = () => {
    void store({ id: active || crypto.randomUUID(), name: name.value.trim(), keys: [...chosen] });
  };
  if (manage) {
    find("details").setAttribute("open", "");
    find(".coverage").hidden = true;
    find(".clear").textContent = "Nieuwe lijst";
    translateMarkup(find(".clear"));
  }
  find(".clear").onclick = () => {
    if (!manage) map.value = "Nederland";
    choose("");
    search.focus();
  };
  remove.onclick = () => {
    if (active && confirm(t("Deze lijst verwijderen?"))) void store();
  };
  difficulty.addEventListener("change", coverage);
  rounds.addEventListener("change", coverage);
  function show() {
    if (map.value === "Nederland") choose("");
    if (map.value === "Mijn gebieden") { find<HTMLDetailsElement>("details").open = true; render(); }
  }
  if (!manage) {
    map.addEventListener("change", show);
    show();
  }
  localize(root, render);
  return { pool, restricted: () => chosen.size > 0 };
}
