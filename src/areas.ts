import { separationMetres, cityKey, regionKey, selectAreas, type Difficulty } from "./game/game.ts";
import { areaName } from "./game/world.ts";
import { loadSelection, listCatalogue } from "./game/locations.ts";
import { language, localize, t, translateMarkup } from "./i18n/i18n.ts";
import { listStorage, parentNames as parents, readLists, updateLists, searchIndex, searchLists, type List } from "./lists.ts";
import "./areas.css";

export async function areaLists(root: HTMLElement, difficulty: HTMLSelectElement, rounds: HTMLSelectElement, manage = false,
  changed?: (keys: Set<string>) => void) {
  const catalogue = await listCatalogue();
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

  root.innerHTML = `<ul class="saved" aria-label="Mijn gebieden"></ul>
    <button class="clear">Nieuw gebied</button>
    <small class="storage-warning" role="alert"></small>
    <section class="editor">
      <h2></h2>
      <input class="search" type="search" placeholder="Zoek land, regio, gemeente, plaats of buurt" aria-label="Zoek land, regio, gemeente, plaats of buurt">
      <div class="matches"></div><div class="chosen"></div>
      <input class="list-name" maxlength="60" placeholder="Naam van het gebied" aria-label="Naam van het gebied">
      <div class="list-actions">
        <button class="save">Opslaan</button>
        <button class="remove">Gebied verwijderen</button>
      </div>
    </section>
    <small role="status"></small>
    <small class="coverage" aria-live="polite"></small>`;
  translateMarkup(root);
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const saved = find(".saved");
  const create = find<HTMLButtonElement>(".clear");
  const search = find<HTMLInputElement>(".search");
  const name = find<HTMLInputElement>(".list-name");
  const save = find<HTMLButtonElement>(".save");
  const remove = find<HTMLButtonElement>(".remove");
  const chosen = new Set<string>();
  let lists: List[] = [];
  let active = "";
  let message = "";
  let dirty = false;
  let creating = false;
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
  // An empty selection would stand for all of the Netherlands.
  const selection = async () => ({ name: name.value.trim(),
    ...chosen.size ? await loadSelection(chosen, level()) : { pool: [], all: [] } });
  function coverage() {
    if (manage) return;
    // Show exact counts without downloading road geometry while editing a list.
    const count = chosen.size ? selectAreas(catalogue, chosen, level())
      .reduce((n, area) => n + (area.roadGroup?.count ?? 1), 0) : 0;
    const label = find(".coverage");
    label.textContent = count === 1 ? t("1 startgebied op dit niveau") : t("{n} startgebieden op dit niveau", { n: count });
    if (!count) label.textContent += " · " + t("Kies een ander niveau of voeg gebieden toe.");
    else if (count < Number(rounds.value)) label.textContent += " · " +
      t("Gebieden kunnen terugkomen. Startplekken liggen minstens {n} m uit elkaar.", { n: separationMetres });
    label.classList.toggle("short", !count);
  }
  const nameIndex = () => ["nl", "en", "de", "fr"].indexOf(language) + 1;
  function title(key: string) {
    const record = options.get(key);
    return record ? record.names?.[nameIndex()] || record.title : t("Gebied niet beschikbaar");
  }
  function savedRow(list: List) {
    const row = document.createElement("li");
    const button = document.createElement("button");
    const contents = document.createElement("small");
    // A province and its capital can share a name.
    const names = [...new Set(list.keys.map(title))];
    const shown = 3;
    button.dataset.list = list.id;
    button.setAttribute("aria-pressed", String(list.id === active));
    contents.textContent = dirty && list.id === active ? t("Niet opgeslagen")
      : names.slice(0, shown).join(", ") + (names.length > shown ? " +" + (names.length - shown) : "");
    button.append(list.name, contents);
    button.onclick = () => {
      if (list.id === active || !mayDiscard()) return;
      choose(list.id);
      // Rendering replaced the pressed button.
      saved.querySelector<HTMLElement>("[aria-pressed=true]")?.focus();
    };
    row.append(button);
    return row;
  }
  function item(key: string, selected: boolean) {
    const record = options.get(key);
    const button = document.createElement("button");
    button.dataset.key = key;
    if (record) {
      const context = parents[record.context]?.[nameIndex()] || record.context;
      button.textContent = (selected ? "− " : "+ ") + title(key) + " · " + t(record.type)
        + (context ? " · " + context : "")
        + (record.type === "Land" ? "" : " · " + areaName(record.country));
    } else {
      button.className = "unavailable";
      button.textContent = "− " + t("Gebied niet beschikbaar") + " · " + key;
    }
    button.onclick = () => {
      if (selected) chosen.delete(key);
      else chosen.add(key);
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
    saved.replaceChildren(...lists.map(savedRow));
    saved.hidden = create.hidden = !lists.length;
    // Saved areas come first. Without any, start on a new one right away.
    const fresh = !active && (creating || dirty || !lists.length);
    create.setAttribute("aria-pressed", String(fresh));
    find(".editor").hidden = !active && !fresh;
    // Counting starts only makes sense once an area is open.
    find(".coverage").hidden = manage || find(".editor").hidden;
    find("h2").textContent = t(active ? "Gebied aanpassen" : "Nieuw gebied");
    find(".storage-warning").textContent = blocked ? t("Je gebieden zijn onleesbaar. Opslaan en verwijderen zijn uitgeschakeld.")
      : partial ? t("Sommige gebieden zijn onleesbaar en blijven bewaard.") : "";
    remove.hidden = !active;
    remove.disabled = blocked;
    find(".chosen").replaceChildren(...[...chosen].map(key => item(key, true)));
    find("[role=status]").textContent = t(message);
    updateSave();
    matches();
    coverage();
    changed?.(chosen);
  }
  function mayDiscard() {
    const original = lists.find(row => row.id === active)?.name ?? "";
    return !dirty && name.value.trim() === original || confirm(t("Niet-opgeslagen wijzigingen weggooien?"));
  }
  function choose(id: string) {
    const list = lists.find(row => row.id === id);
    active = list?.id ?? "";
    chosen.clear();
    list?.keys.forEach(key => chosen.add(key));
    name.value = list?.name ?? "";
    search.value = message = "";
    dirty = creating = false;
    render();
  }
  async function store(replacement?: List) {
    if (blocked || root.inert) return;
    const original = lists.find(row => row.id === active);
    let stored = false;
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
        message = "Dit gebied is elders gewijzigd. Kies het opnieuw of sla je wijzigingen onder een andere naam op.";
        return;
      }
      const raw = JSON.stringify(rows);
      localStorage.setItem(listStorage, raw);
      lists = readLists(raw).lists;
      choose(replacement?.id ?? "");
      stored = true;
      message = replacement ? "Gebied opgeslagen." : "Gebied verwijderd.";
    }
    root.inert = true;
    try {
      if (navigator.locks) await navigator.locks.request(listStorage, write);
      else write();
    } catch {
      message = "Je gebieden zijn niet beschikbaar. Je kunt wel spelen.";
      try { load(); } catch { blocked = true; }
    } finally {
      root.inert = false;
    }
    render();
    // Making the form inert dropped the focus.
    const next = !stored ? name : saved.querySelector<HTMLElement>("[aria-pressed=true]") ?? (create.hidden ? search : create);
    next.focus();
  }
  search.oninput = matches;
  name.oninput = () => {
    find("[role=status]").textContent = message = "";
    updateSave();
  };
  save.onclick = () => {
    void store({ id: active || crypto.randomUUID(), name: name.value.trim(), keys: [...chosen] });
  };
  create.onclick = () => {
    if (create.getAttribute("aria-pressed") === "true") return search.focus();
    if (!mayDiscard()) return;
    choose("");
    creating = true;
    render();
    search.focus();
  };
  remove.onclick = () => {
    if (active && confirm(t("Dit gebied verwijderen?"))) void store();
  };
  difficulty.addEventListener("change", coverage);
  rounds.addEventListener("change", coverage);
  localize(root, render);
  return { selection };
}
