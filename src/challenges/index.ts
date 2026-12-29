import { explainChoice } from "../choice-help.ts";
import { worldAreas } from "../game/locations.ts";
import { areaName } from "../game/world.ts";
import { locale, localize, translatedText } from "../i18n/i18n.ts";
import { searchIndex, searchLists } from "../lists.ts";
import { decodeChallenge, decodeResult, encodeChallenge, encodeResult, maxRounds } from "./codes.ts";
import { label } from "./labels.ts";
import "./style.css";

export { decodeChallenge };

type Key = Parameters<typeof label>[0];

function add<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, key?: Key) {
  const node = document.createElement(tag);
  if (key) translatedText(node, () => label(key));
  parent.append(node);
  return node;
}

function field(parent: HTMLElement, key: Key, value?: string) {
  const row = add(parent, "div");
  row.className = "challenge-field";
  const caption = add(row, "label");
  add(caption, "span", key);
  const input = add(caption, "input");
  input.autocomplete = "off";
  input.spellcheck = false;
  if (value !== undefined) {
    input.readOnly = true;
    input.value = value;
    input.onclick = () => input.select();
    const copy = add(row, "button");
    let status: Key = "copy";
    const render = () => { copy.textContent = label(status); };
    localize(copy, render);
    copy.onclick = async () => {
      const current = input.value;
      try {
        await navigator.clipboard.writeText(current);
        status = "copied";
      } catch {
        input.focus();
        input.select();
        status = "manual";
      }
      render();
    };
  }
  return input;
}

const route = (code: string) => "#waar?challenge=" + code;

export function openChallenges(root: HTMLElement): void {
  root.replaceChildren();
  const box = add(root, "section");
  box.className = "challenge-maker";
  add(box, "h1", "title");
  add(box, "p", "intro");
  const search = field(box, "search");
  search.type = "search";
  explainChoice(search, "challenge");
  const matches = add(box, "div");
  matches.className = "challenge-matches";
  const selection = add(box, "ol");
  const share = add(box, "div");
  const chosen = new Set<string>();
  const index = new Map<string, ReturnType<typeof searchIndex>>();
  const name = (key: string) => {
    const area = worldAreas[Number(key)];
    return area.title + " · " + areaName(area.country);
  };
  function find() {
    matches.replaceChildren();
    if (search.disabled) return;
    const hits = searchLists(index, chosen, search.value);
    if (!hits) return;
    if (!hits.length) matches.textContent = label("empty");
    for (const key of hits) {
      const button = add(matches, "button");
      button.textContent = "+ " + name(key);
      button.onclick = () => {
        chosen.add(key);
        search.value = "";
        render();
        if (!search.disabled) search.focus();
        else share.querySelector("input")?.focus();
      };
    }
  }
  function render() {
    search.disabled = chosen.size === maxRounds;
    find();
    selection.replaceChildren();
    for (const key of chosen) {
      const item = add(selection, "li");
      const button = add(item, "button");
      button.textContent = "− " + name(key);
      button.setAttribute("aria-label", label("remove") + " " + name(key));
      button.onclick = () => {
        chosen.delete(key);
        render();
        search.focus();
      };
    }
    share.replaceChildren();
    if (!chosen.size) return;
    const code = encodeChallenge(Array.from(chosen, Number));
    const hash = route(code);
    field(share, "enter", code);
    field(share, "link", location.origin + location.pathname + hash);
    const play = add(share, "a", "play");
    play.className = "action";
    play.href = hash;
  }
  search.oninput = find;
  localize(selection, () => {
    const countries = new Map<string, string>();
    for (const area of worldAreas) {
      if (!countries.has(area.country)) countries.set(area.country, areaName(area.country));
      index.set(String(area.id), searchIndex(area.title, countries.get(area.country)!, area.country));
    }
    render();
  });

  const join = add(box, "details");
  add(join, "summary", "start");
  const form = add(join, "form");
  const input = field(form, "enter");
  explainChoice(input, "code");
  const error = add(form, "div", "invalid");
  error.setAttribute("role", "alert");
  error.hidden = true;
  input.oninput = () => { error.hidden = true; };
  add(form, "button", "start").className = "action";
  form.onsubmit = event => {
    event.preventDefault();
    const code = input.value.trim();
    try { decodeChallenge(code); }
    catch { error.hidden = false; return; }
    location.hash = route(code);
  };
  comparison(box);
}

export function showComparison(root: HTMLElement, code: string, distances: number[]): void {
  comparison(root, encodeResult(code, distances));
}

function comparison(root: HTMLElement, own?: string) {
  const box = add(root, "details");
  box.className = "challenge-results";
  add(box, "summary", "compare");
  add(box, "p", "share");
  const mine = field(box, "mine", own);
  const other = field(box, "other");
  const output = add(box, "div");
  output.setAttribute("role", "status");
  function compare() {
    output.replaceChildren();
    if (!mine.value.trim() || !other.value.trim()) return;
    let a, b;
    try {
      a = decodeResult(mine.value.trim());
      b = decodeResult(other.value.trim());
    } catch {
      output.textContent = label("invalid");
      return;
    }
    if (a.game !== b.game) {
      output.textContent = label("mismatch");
      return;
    }
    add(output, "strong", a.total === b.total ? "tie" : a.total < b.total ? "win" : "lose");
    const table = add(output, "table");
    const head = table.insertRow();
    add(head, "th");
    add(head, "th", "you");
    add(head, "th", "them");
    function row(title: string, left: number, right: number) {
      const tr = table.insertRow();
      add(tr, "th").textContent = title;
      for (const n of [left, right]) tr.insertCell().textContent = (n / 1000).toLocaleString(locale) + " km";
    }
    a.metres.forEach((n, i) => row(String(i + 1), n, b.metres[i]));
    if (a.metres.length > 1) row(label("total"), a.total, b.total);
  }
  mine.oninput = other.oninput = compare;
  localize(output, compare);
}
