import { separationMetres, cityKey, regionKey, selectedRoads, selectAreas, type Difficulty } from "./game/game.ts";
import { areaName } from "./game/world.ts";
import { countryRoads, listCatalogue } from "./game/locations.ts";
import { language, localize, t, translateMarkup } from "./i18n/i18n.ts";
import "./areas.css";

type List = { id: string; name: string; keys: string[] };
const storage = "somewhere.areas.v1";
const normalize = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export async function areaLists(root: HTMLElement, difficulty: HTMLSelectElement, rounds: HTMLSelectElement, manage = false) {
  const catalogue = await listCatalogue();
  const map = document.querySelector<HTMLSelectElement>("#region")!;
  const options = new Map<string, { type: string; title: string; context: string; index: string; country: string; names?: string[] }>();
  const aliases = new Map([["Friesland", "Fryslân"], ["'s-Gravenhage", "Den Haag"], ["'s-Hertogenbosch", "Den Bosch"]]);
  const countries = ["nl", "en", "de", "fr"].map(locale => new Intl.DisplayNames([locale], { type: "region" }));
  function add(key: string, type: string, title: string, context = "", country = "NL", names?: string[]) {
    if (!options.has(key)) options.set(key, { type, title, context, country, names,
      index: normalize([title, context, aliases.get(title), ...(names ?? []), country].join(" ")) });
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
  const search = find<HTMLInputElement>(".search");
  const name = find<HTMLInputElement>(".list-name");
  const save = find<HTMLButtonElement>(".save");
  const chosen = new Set<string>();
  let lists: List[] = [];
  let active = "";
  let message = "";
  let dirty = false;
  try {
    const data = JSON.parse(localStorage.getItem(storage) ?? "[]");
    if (!Array.isArray(data) || !data.every(row => typeof row?.id === "string" &&
      typeof row.name === "string" && Array.isArray(row.keys) && row.keys.length &&
      row.keys.every((key: unknown) => typeof key === "string" && options.has(key)))) throw Error();
    lists = data;
  } catch { message = "Lijsten niet beschikbaar. Je kunt wel spelen."; }

  const level = () => difficulty.value as Difficulty;
  const empty = () => !chosen.size && map.value === "Mijn gebieden";
  async function pool() {
    if (empty()) return [];
    const { countries } = selectedRoads(catalogue.regions, chosen, level());
    const packs = await Promise.all([...countries].map(countryRoads));
    const roads = Object.assign({}, ...packs);
    return selectAreas({ ...catalogue, roads }, chosen, level());
  }
  function coverage() {
    if (manage) return;
    // Show exact counts without downloading road geometry while editing a list.
    const count = empty() ? 0 : selectAreas(catalogue, chosen, level()).length
      + selectedRoads(catalogue.regions, chosen, level()).count;
    const label = find(".coverage");
    label.textContent = count === 1 ? t("1 startgebied op dit niveau") : t("{n} startgebieden op dit niveau", { n: count });
    if (!count) label.textContent += " · " + t("Kies een ander niveau of voeg gebieden toe.");
    else if (count < Number(rounds.value)) label.textContent += " · " +
      t("Gebieden kunnen terugkomen. Startplekken liggen minstens {n} m uit elkaar.", { n: separationMetres });
    label.classList.toggle("short", !count);
  }
  function item(key: string, selected: boolean) {
    const record = options.get(key)!;
    const button = document.createElement("button");
    button.dataset.key = key;
    const index = ["nl", "en", "de", "fr"].indexOf(language) + 1;
    const title = record.names?.[index] || record.title;
    const context = parents[record.context]?.[index] || record.context;
    button.textContent = (selected ? "− " : "+ ") + title + " · " + t(record.type)
      + (context ? " · " + context : "")
      + (record.type === "Land" ? "" : " · " + areaName(record.country));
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
    const query = normalize(search.value);
    if (!query) return;
    const exact = (row: { title: string; names?: string[] }) =>
      Number([row.title, ...(row.names ?? [])].some(name => name && normalize(name) === query));
    const hits = [...options].filter(([key, row]) => !chosen.has(key) && row.index.includes(query))
      .sort(([, a], [, b]) => exact(b) - exact(a) || a.index.indexOf(query) - b.index.indexOf(query));
    for (const [key] of hits.slice(0, 12)) result.append(item(key, false));
    if (!hits.length) result.textContent = t("Geen gebieden gevonden.");
  }
  function render() {
    saved.replaceChildren(new Option(t(manage || map.value === "Mijn gebieden" ? "Nieuwe lijst" : "Heel Nederland"), ""));
    for (const list of lists) saved.add(new Option(list.name, list.id));
    if (dirty) saved.add(new Option(t("Niet opgeslagen"), "draft"));
    saved.value = dirty ? "draft" : active;
    find(".remove").hidden = !active;
    find(".chosen").replaceChildren(...[...chosen].map(key => item(key, true)));
    find("[role=status]").textContent = t(message);
    save.disabled = !chosen.size || !name.value.trim();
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
  function store(next: List[], id: string) {
    try {
      localStorage.setItem(storage, JSON.stringify(next));
      lists = next;
      choose(id);
      message = id ? "Lijst opgeslagen." : "Lijst verwijderd.";
    } catch { message = "Lijsten niet beschikbaar. Je kunt wel spelen."; }
    render();
  }
  search.oninput = matches;
  saved.onchange = () => choose(saved.value);
  name.oninput = () => {
    find("[role=status]").textContent = message = "";
    save.disabled = !chosen.size || !name.value.trim();
  };
  save.onclick = () => {
    const title = name.value.trim();
    if (lists.some(row => row.id !== active && row.name.toLowerCase() === title.toLowerCase())) {
      message = "Deze naam bestaat al.";
      return render();
    }
    const list = { id: active || crypto.randomUUID(), name: title, keys: [...chosen] };
    store([...lists.filter(row => row.id !== active), list], list.id);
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
  find(".remove").onclick = () => {
    if (active && confirm(t("Deze lijst verwijderen?"))) store(lists.filter(row => row.id !== active), "");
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
