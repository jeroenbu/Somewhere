import { selectDutch, type Difficulty } from "./game.ts";
import { loadNetherlands } from "./locations.ts";
import { localize, t, translateMarkup } from "./i18n.ts";
import "./areas.css";

type List = { id: string; name: string; keys: string[] };
const storage = "somewhere.areas.v1";
const normalize = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")
  .replace(/[^a-z0-9]+/g, " ").trim();

export async function areaLists(root: HTMLElement, difficulty: HTMLSelectElement, rounds: HTMLSelectElement) {
  const catalogue = await loadNetherlands();
  const options = new Map<string, { type: string; title: string; context: string; index: string }>();
  const aliases = new Map([["Friesland", "Fryslân"], ["'s-Gravenhage", "Den Haag"], ["'s-Hertogenbosch", "Den Bosch"]]);
  function add(key: string, type: string, title: string, context = "") {
    if (!options.has(key)) options.set(key, { type, title, context,
      index: normalize(title + " " + context + " " + (aliases.get(title) ?? "")) });
  }
  for (const p of catalogue) {
    add("P:" + p.province, "Provincie", p.province);
    add("M:" + p.municipality, "Gemeente", p.municipality, p.province);
    add(p.code, "Buurt", p.neighbourhood, p.municipality + " · " + p.province);
  }

  root.innerHTML = `<label>Mijn gebieden<select class="saved"></select></label>
    <details><summary>Gebieden kiezen</summary>
      <input class="search" type="search" placeholder="Zoek provincie, gemeente of buurt" aria-label="Zoek provincie, gemeente of buurt">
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

  function pool() { return selectDutch(catalogue, chosen, difficulty.value as Difficulty); }
  function coverage() {
    const count = pool().length;
    const label = find(".coverage");
    label.textContent = count === 1 ? t("1 buurt op dit niveau") : t("{n} buurten op dit niveau", { n: count });
    if (count < Number(rounds.value)) label.textContent += " · " + t("Kies minder rondes, een ander niveau of meer gebieden.");
    label.classList.toggle("short", count < Number(rounds.value));
  }
  function item(key: string, selected: boolean) {
    const record = options.get(key)!;
    const button = document.createElement("button");
    button.dataset.key = key;
    button.textContent = (selected ? "− " : "+ ") + record.title + " · " + t(record.type)
      + (record.context ? " · " + record.context : "");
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
    const query = normalize(search.value);
    if (!query) return;
    const hits = [...options].filter(([key, row]) => !chosen.has(key) && row.index.includes(query))
      .sort(([, a], [, b]) => Number(normalize(b.title) === query) - Number(normalize(a.title) === query) || a.index.indexOf(query) - b.index.indexOf(query));
    for (const [key] of hits.slice(0, 12)) result.append(item(key, false));
    if (!hits.length) result.textContent = t("Geen gebieden gevonden.");
  }
  function render() {
    saved.replaceChildren(new Option(t("Heel Nederland"), ""));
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
  find(".clear").onclick = () => choose("");
  find(".remove").onclick = () => {
    if (active && confirm(t("Deze lijst verwijderen?"))) store(lists.filter(row => row.id !== active), "");
  };
  difficulty.addEventListener("change", coverage);
  rounds.addEventListener("change", coverage);
  localize(root, render);
  return { pool, restricted: () => chosen.size > 0 };
}
