import { areaName, worldTitle } from "../game/world.ts";
import { distanceText, locale, localize, t } from "../i18n/i18n.ts";
import { groupPlaces, missedLastTime, type PlaceRecord, type Round } from "./analysis.ts";
import { clearJournal, journalLimit, readJournal, saveJournalNote, type JournalNote } from "./history.ts";
import { lt, number } from "./text.ts";
import { clueBlock, h, plural } from "./view.ts";

type Item = {
  key: string;
  record?: PlaceRecord;
  note?: JournalNote;
  title: string;
  place?: string;
  country?: string;
};

const display = (item: Pick<Item, "title" | "place" | "country">) =>
  item.place && item.country ? worldTitle({ title: item.place, country: item.country }) : t(item.title);

export function journalPanel(host: HTMLElement, rounds: Round[], focus?: string) {
  const records = groupPlaces(rounds);
  let journal = readJournal();
  let filter: "all" | "revisit" | "notes" = "all";
  let selected: string | undefined = focus;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });

  function items(): Item[] {
    const byKey = new Map<string, Item>(records.map(record => [record.key,
      { key: record.key, record, note: journal[record.key], title: record.title, place: record.place, country: record.country }]));
    for (const [key, note] of Object.entries(journal)) {
      if (!byKey.has(key)) byKey.set(key, { key, note, title: note.title, place: note.place, country: note.country });
    }
    return [...byKey.values()].sort((a, b) => (b.record?.last ?? b.note?.updated ?? 0) - (a.record?.last ?? a.note?.updated ?? 0));
  }
  const wantsRevisit = (item: Item) => item.note?.revisit === true || item.record?.wishlist === true
    || (!!item.record && missedLastTime(item.record));

  function build() {
    journal = readJournal();
    host.replaceChildren();
    const all = items();
    const shown = all.filter(item => filter === "all" || (filter === "revisit" ? wantsRevisit(item) : !!item.note?.text));
    if (!shown.some(item => item.key === selected)) selected = shown[0]?.key;

    const picker = h("select", { "aria-label": lt("Toon plekken") });
    for (const [value, text] of [["all", "Alle plekken"], ["revisit", "Om terug te keren"], ["notes", "Met notitie"]] as const) {
      picker.add(new Option(lt(text), value));
    }
    picker.value = filter;
    picker.onchange = () => { filter = picker.value as typeof filter; build(); };

    const list = h("ul", { class: "learn-places" });
    for (const item of shown) {
      const record = item.record;
      const badges = [
        item.note?.revisit && "↩ " + lt("Terugkeren"),
        item.note?.text && lt("Notitie"),
        !item.note?.revisit && record && missedLastTime(record) && lt("Vorige keer ver ernaast"),
      ].filter(Boolean).join(" · ");
      const button = h("button", { type: "button", "aria-current": item.key === selected },
        h("span", { class: "learn-name" }, display(item)),
        h("small", {}, record ? plural(record.rounds.length, "1 bezoek", "{n} bezoeken") + " · " + date.format(record.last)
          : lt("Alleen een notitie")),
        badges && h("small", { class: "learn-badges" }, badges));
      button.onclick = () => { selected = item.key; build(); (host.querySelector("[aria-current=true]") as HTMLElement | null)?.focus({ preventScroll: true }); };
      list.append(h("li", {}, button));
    }
    if (!shown.length) list.append(h("li", { class: "learn-muted" }, all.length
      ? lt("Geen plekken in deze selectie.")
      : lt("Je dagboek vult zich na je eerste Street View-ronde. Je kunt per plek een notitie bewaren.")));

    const active = shown.find(item => item.key === selected);
    const status = h("p", { class: "learn-status", role: "status" });
    const clear = h("button", { type: "button", class: "learn-danger" }, lt("Wis alle dagboeknotities"));
    clear.disabled = !Object.keys(journal).length;
    clear.onclick = () => {
      if (!confirm(lt("Alle notities en terugkeermarkeringen uit je dagboek definitief wissen? Je rondes blijven bewaard."))) return;
      if (!clearJournal()) status.textContent = lt("Niet gewist. Controleer je browseropslag.");
      else { selected = undefined; build(); }
    };
    host.append(h("section", { class: "learn-journal" },
      h("p", { class: "learn-intro" }, lt("Bewaar per plek wat je wilt onthouden en markeer plekken om opnieuw te bezoeken. Je notities blijven op dit apparaat, ook als je rondes wist.")),
      h("div", { class: "learn-layout" },
        h("div", {}, h("label", { class: "learn-field" }, h("span", {}, lt("Toon plekken")), picker), list, clear, status),
        h("div", { class: "learn-detail" }, active ? detail(active, status) : h("p", { class: "learn-muted" }, lt("Kies een plek om je notitie te lezen of te schrijven."))))));
  }

  function detail(item: Item, status: HTMLElement) {
    const record = item.record;
    const current = (): JournalNote => journal[item.key] ?? item.note
      ?? { text: "", revisit: false, title: item.title, place: item.place, country: item.country, updated: 0 };
    const box = h("textarea", { rows: 5, maxlength: journalLimit, "aria-describedby": "learn-note-help" }) as HTMLTextAreaElement;
    box.value = current().text;
    const help = h("small", { id: "learn-note-help" }, lt("Wordt bewaard op dit apparaat. Maximaal {n} tekens.", { n: journalLimit }));
    let timer: ReturnType<typeof setTimeout> | undefined;
    const save = (patch: Partial<JournalNote>) => {
      const ok = saveJournalNote(item.key, { ...current(), ...patch, text: patch.text ?? box.value });
      journal = readJournal();
      status.textContent = ok ? lt("Bewaard op dit apparaat.") : lt("Niet bewaard. Controleer je browseropslag.");
      return ok;
    };
    box.oninput = () => { clearTimeout(timer); timer = setTimeout(() => save({}), 500); };
    box.onblur = () => { clearTimeout(timer); if (box.value !== current().text) save({}); };

    const revisit = h("button", { type: "button", "aria-pressed": current().revisit }, "↩ " + lt("Hier wil ik terugkomen"));
    revisit.onclick = () => {
      const next = !(journal[item.key]?.revisit ?? false);
      if (save({ revisit: next })) revisit.setAttribute("aria-pressed", String(next));
    };

    const parts: (Node | false)[] = [h("h3", {}, display(item))];
    if (record) {
      const measured = record.rounds.filter(round => round.km !== undefined);
      parts.push(h("p", {}, plural(record.rounds.length, "1 bezoek", "{n} bezoeken") + " · " +
        (record.first === record.last ? date.format(record.last)
          : lt("van {from} tot {to}", { from: date.format(record.first), to: date.format(record.last) }))));
      if (record.bestKm !== undefined) parts.push(h("p", {}, lt("Beste: {best} ernaast · laatste: {latest} ernaast",
        { best: distanceText(record.bestKm, 0), latest: distanceText(record.latestKm!, 0) })));
      if (record.improvement !== undefined && Math.abs(record.improvement) >= 50) parts.push(h("p", {}, record.improvement > 0
        ? lt("Je pin lag de laatste keer {km} km dichter bij dan de eerste keer.", { km: number(record.improvement) })
        : lt("Je pin lag de laatste keer {km} km verder weg dan de eerste keer.", { km: number(-record.improvement) })));
      if (missedLastTime(record)) parts.push(h("p", { class: "learn-hint" },
        lt("Vorige keer zat je {km} ernaast ({points} punten). Dit is een mooie plek om terug te komen.",
          { km: distanceText(record.latestKm!, 0), points: number(record.latestPoints!) })));
      if (measured.length) parts.push(h("table", { class: "learn-visits" },
        h("caption", { class: "sr-only" }, lt("Bezoeken")),
        h("thead", {}, h("tr", {}, h("th", { scope: "col" }, lt("Datum")), h("th", { scope: "col" }, lt("Afstand")), h("th", { scope: "col" }, lt("Hints")))),
        h("tbody", {}, ...record.rounds.map(round => h("tr", {}, h("td", {}, date.format(round.played)),
          h("td", {}, round.km === undefined ? "–" : distanceText(round.km)), h("td", {}, number(round.hints)))))));
      if (record.observations.length) parts.push(h("h4", {}, lt("Wat je zag")), h("ul", {}, ...record.observations.map(text => h("li", {}, text))));
    } else parts.push(h("p", { class: "learn-muted" }, lt("Je rondes voor deze plek zijn gewist. Je notitie is bewaard.")));
    parts.push(
      h("label", { class: "learn-field" }, h("span", {}, lt("Mijn notitie")), box), help,
      h("div", { class: "learn-actions" }, revisit));
    if (item.country) {
      const clues = h("details", {}, h("summary", {}, lt("Aanwijzingen voor {country}", { country: areaName(item.country) })), clueBlock(item.country));
      parts.push(clues);
    }
    return h("div", {}, ...parts);
  }

  localize(host, build);
}
