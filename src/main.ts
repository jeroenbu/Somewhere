import { menuGuide } from "./menu-guide.ts";
import { scoreLabel } from "./score.ts";
import { rememberStart, showStreet, centreGuessMap, checkQuota, createGuessMap, hasStreet, prepareStreet, StreetError } from "./panorama.ts";
import { curatedKey } from "./game/version.ts";
import { startHints } from "./hints.ts";
import { dailyRandom, pickWorld, distance, curatedOrder, listBounds, historyLimit, listCandidates, withinRadius, type Point } from "./game/game.ts";
import { areaName, remember, worldPicker, worldTitle } from "./game/world.ts";
import { mapNames, resolveRoads, type ListArea, pools, worldAreas, type Place, type WorldArea } from "./game/locations.ts";
import { renderMap, texel } from "./practice.ts";
import { openAtlas, previousVisits, saveVisit } from "./atlas.ts";
import { locale, t, localize, translatedText, translateMarkup } from "./i18n/i18n.ts";

const route = location.hash.slice(1);
window.addEventListener("hashchange", () => location.reload());
const manage = route === "gebieden";
const daily = route === "vandaag";
const useStreet = (daily || route === "waar") && hasStreet;
const el = (id: string) => document.getElementById(id)!;
const play = el("play") as HTMLButtonElement;
const guess = el("guess") as HTMLButtonElement;
const retryNotice = document.createElement("div");
retryNotice.id = "retry-error";
retryNotice.setAttribute("role", "alert");
guess.before(retryNotice);
const select = (id: string) => (el(id) as HTMLSelectElement).value;
const pick = worldPicker(el("difficulty"));
const area = el("area") as HTMLSelectElement;
const note = el("note") as HTMLInputElement;
const radius = () => Number(select("radius"));
let circle: google.maps.Circle | undefined;
let curated: Place[] = [];
const usesLists = (region: string) => region === "Nederland" || region === "Mijn gebieden";
let askProvince = false;
let listPool: ListArea[] = [];
let bounds: google.maps.LatLngBoundsLiteral | undefined;
let lists: ReturnType<typeof import("./areas.ts").areaLists> | undefined;
function loadLists() {
  const root = el("areas");
  if (!lists) {
    root.textContent = t("Gebieden laden…");
    lists = import("./areas.ts").then(module => module.areaLists(root,
      el("difficulty").querySelector("select")!, el("rounds") as HTMLSelectElement, manage))
      .catch(() => {
        lists = undefined;
        root.textContent = t("De gebieden konden niet laden.");
        throw new StreetError(root.textContent);
      });
  }
  return lists;
}
let recent: string[] = [];
window.addEventListener("storage", event => {
  if (event.key === curatedKey || event.key === null) recent = event.newValue ? recentTitles() : [];
});
function recentTitles() {
  try {
    const saved = JSON.parse(localStorage.getItem(curatedKey) ?? "null");
    if (Array.isArray(saved) && saved.every(item => typeof item === "string")) return saved;
  } catch { /* Fall back to the current session. */ }
  return recent.length ? recent : previousVisits();
}

function rememberPlace(place: Place) {
  const id = "code" in place ? (place as ListArea).code : place.title;
  recent = [...new Set([id, ...recent])].slice(0, historyLimit);
  try { localStorage.setItem(curatedKey, JSON.stringify(recent)); } catch { /* Session only. */ }
}

let targets: Place[] = [],
  round = 0,
  total = 0;
let actual: Point, pin: Point | undefined;
let usage: ReturnType<typeof startHints>;
let phase: "loading" | "guess" | "answer" = "loading";
let street: ReturnType<typeof showStreet> | undefined;
let map: google.maps.Map;
let markers: google.maps.Marker[] = [];
const format = (km: number) =>
  km.toLocaleString(locale, { maximumFractionDigits: 1 }) + " km";
function home() {
  location.hash = "";
}
el("home").onclick = el("back").onclick = home;
async function openPage() {
  const root = el("module");
  el("back").hidden = !route;
  if (manage) {
    el("start").hidden = el("areas").hidden = false;
    play.hidden = el("setup").hidden = true;
    const start = el("start");
    translatedText(start.querySelector("h1")!, () => t("Mijn gebieden"));
    translatedText(start.querySelector("p")!, () => t("Maak een lijst of kies een bestaande lijst om die te bewerken."));
    start.querySelector("p")!.after(el("areas"));
    await loadLists().catch(() => {});
    return;
  }
  if (daily || route === "waar" || route === "oefenen") {
    if (daily) {
      el("settings").hidden = true;
      translatedText(el("start").querySelector("h1")!, () => t("De plek van vandaag"));
      translatedText(el("start").querySelector("p")!, () => hasStreet
        ? t("Elke dag dezelfde startplek voor iedereen. Starten telt als één Street View-ronde.")
        : t("Voor de dagplek heb je een Street View-sleutel nodig. Je kunt wel oefenen met de illustratie."));
    }
    el("start").hidden = false;
    const region = el("region") as HTMLSelectElement;
    for (const name of mapNames) region.add(new Option(name, name));
    translateMarkup(region);
    region.onchange = () => {
      el("difficulty").hidden = region.value !== "Wereld" && !usesLists(region.value);
      el("areas").hidden = !usesLists(region.value);
      el("error").textContent = "";
      if (usesLists(region.value)) void loadLists().catch(() => {});
    };
    if (route === "oefenen") play.click();
    return;
  }
  root.hidden = false;
  switch (route) {
    case "reeks": return (await import("./streak.ts")).openStreak(root);
    case "atlas": return openAtlas(root);
    case "groep": return (await import("./group/group.ts")).openGroup(root);
    default:
      root.hidden = true;
      menuGuide(el("menu"), hasStreet);
      el("menu").hidden = false;
  }
}

if (!useStreet) {
  el("settings").hidden = true;
  el("setup").hidden = false;
  translatedText(play, () => t("Probeer een oefenronde"));
} else {
  play.disabled = true;
  checkQuota(false)
    .then((status) => {
      translatedText(el("status"), status);
      play.disabled = false;
    })
    .catch(fail);
}
function errorText(error: unknown) {
  return error instanceof StreetError
    ? error.message
    : t("Street View kon niet laden. Controleer je verbinding, Maps-sleutel en facturering en probeer opnieuw.");
}
function fail(error?: unknown) {
  street?.close();
  street = undefined;
  el("settings").inert = false;
  el("game").hidden = true;
  el("start").hidden = false;
  translatedText(el("status"), () => "");
  el("error").textContent = errorText(error);
  play.disabled = false;
  round = total = 0;
}
function retry(error: unknown) {
  phase = "answer";
  retryNotice.textContent = errorText(error);
  translatedText(guess, () => t("Ronde opnieuw proberen"));
  guess.disabled = false;
}
function viewerFailed(error: StreetError) {
  if (!round) return fail(error);
  street?.close();
  street = undefined;
  if (phase === "loading") return;
  el("hints").hidden = el("extras").hidden = true;
  if (phase === "guess") retry(error);
  else retryNotice.textContent = error.message;
}
function place(p: Point) {
  if (phase !== "guess") return;
  pin = p;
  guess.disabled = false;
  translatedText(guess, () => t("Bevestig mijn gok"));
  if (useStreet) {
    circle?.setMap(null);
    if (radius()) {
      circle = new google.maps.Circle({
        map, center: p, radius: radius() * 1000, clickable: false,
        strokeColor: "#124a46", fillColor: "#124a46", strokeWeight: 2,
      });
    }
    markers[0]?.setMap(null);
    markers[0] = new google.maps.Marker({ map, position: p, label: "?" });
  } else renderDemo();
}
function renderDemo() {
  renderMap(el("map"), place, pin, phase === "answer" ? actual : undefined, radius());
}
el("radius").onchange = () => {
  if (pin) place(pin);
};
async function next() {
  phase = "loading";
  guess.disabled = true;
  retryNotice.textContent = "";
  const random = daily ? dailyRandom() : Math.random;
  if (useStreet && usesLists(select("region"))) {
    curated = await resolveRoads(listCandidates(listPool, recent, random, targets.slice(0, round)), recent, random)
      .catch(() => { throw new StreetError(t("De gebieden konden niet laden.")); });
  }
  const target = daily ? (tried: WorldArea[]) => pickWorld(worldAreas, [], "mixed", tried, random)
    : select("region") === "Wereld" ? pick : curated;
  const start = useStreet ? await prepareStreet(target, true, random, daily) : undefined;
  // Keep the previous answer and its inputs intact until the next lookup succeeds.
  pin = undefined;
  circle?.setMap(null);
  area.value = "";
  note.value = "";
  (el("radius") as HTMLSelectElement).value = "0";
  el("extras").hidden = false;
  el("extras").removeAttribute("open");
  el("clue").hidden = true;
  el("clue").removeAttribute("open");
  translatedText(guess, () => t("Kies een plek op de kaart"));
  translatedText(el("answer"), () => "");
  el("hints").hidden = true;
  el("start").hidden = true;
  el("game").hidden = false;
  const current = round + 1;
  translatedText(el("status"), () => useStreet
    ? daily ? t("De plek van vandaag") : t("Ronde {round} / {total}", { round: current, total: targets.length })
    : t("Oefenronde"));
  if (!start) {
    actual = texel;
    renderDemo();
  } else {
    map ??= createGuessMap(el("map"), place);
    markers.forEach((m) => m.setMap(null));
    markers = [];
    actual = start.actual;
    rememberStart(actual);
    if (start.area) {
      targets[round] = start.area;
      remember(start.area);
    } else if (start.place) {
      targets[round] = start.place;
      const skipped = curated.splice(0, curated.indexOf(start.place));
      curated.shift();
      curated.push(...skipped);
      rememberPlace(start.place);
    }
    if (bounds) map.fitBounds(bounds, 28);
    else centreGuessMap(map, select("region"));
  }
  usage = startHints(el("hints"), targets[round], askProvince ? "Nederland" : select("region"));
  if (start) {
    if (street) street.restart(start.pano);
    else street = showStreet(el("street"), start.pano, () => usage.step(), el("hints"), viewerFailed, select("movement"));
  }
  phase = "guess";
}
play.onclick = async () => {
  play.disabled = true;
  el("settings").inert = true;
  el("error").textContent = "";
  try {
    if (useStreet) {
      const region = select("region");
      const custom = usesLists(region);
      const selection = custom ? await loadLists() : undefined;
      if (selection) listPool = await selection.pool().catch(() => {
        throw new StreetError(t("De gebieden konden niet laden."));
      });
      const province = custom && listPool.every(p => !p.foreign);
      askProvince = province;
      const pool = custom ? listPool : pools[region];
      const count = daily ? 1 : Number(select("rounds"));
      if (custom && !pool.length)
        throw new StreetError(t("Kies een ander niveau of voeg gebieden toe."));
      bounds = selection?.restricted() ? listBounds(listPool) : undefined;
      targets = new Array(count);
      if (region !== "Wereld") {
        recent = recentTitles();
        if (!custom) curated = curatedOrder(pool, recent);
      }
      el("area-label").hidden = custom && new Set(listPool.map(p => province ? p.province : p.country)).size === 1;
      translatedText(el("area-label").querySelector("span")!, () => province ? t("Provincie") : t("Land"));
      area.value = "";
      const names = new Set(pool.map((p) => province ? p.province! : p.country));
      localize(area, () => {
        const choice = area.value;
        area.replaceChildren(new Option(t("Geen keuze"), ""));
        for (const name of [...names].sort((a, b) => areaName(a).localeCompare(areaName(b), locale)))
          area.add(new Option(areaName(name), name));
        area.value = choice;
      });
    }
    await next();
  } catch (error) {
    fail(error);
  }
};
guess.onclick = () => {
  if (phase === "answer") {
    if (round >= targets.length) home();
    else next().catch(retry);
    return;
  }
  if (!pin) return;
  el("hints").hidden = true;
  street?.stopTracking();
  phase = "answer";
  round++;
  const km = distance(pin, actual);
  total += km;
  const target = targets[round - 1];
  const world = select("region") === "Wereld" ? target as WorldArea : (target as ListArea)?.foreign;
  const title = () => world ? worldTitle(world)
    : target?.title ?? "Vuurtoren van Texel";
  el("extras").hidden = true;
  el("clue").hidden = false;
  const clue = () => target
    ? t("Kenmerkend voor de omgeving, soms buiten beeld: {clue}.", { clue: t(target.clue) })
    : t("De rood-witte vuurtoren met zijn donkere lantaarn staat tussen de duinen aan de noordkant van Texel.");
  const observation = note.value.trim();
  translatedText(el("clue").querySelector("p")!, () =>
    clue() + (observation ? " " + t("Jij zag: {observation}", { observation }) : ""));
  const help = usage();
  saveVisit({
    world: world && { place: world.title, country: world.country },
    title: title(), actual: target ? { lat: target.lat, lng: target.lng } : texel,
    guess: pin, km, note: observation, ...help, individual: useStreet,
  });
  if (useStreet) {
    markers.push(new google.maps.Marker({ map, position: actual, label: "!" }));
    map.fitBounds(
      new google.maps.LatLngBounds().extend(pin).extend(actual),
      45,
    );
  } else renderDemo();
  localize(el("answer"), () => {
    el("answer").textContent =
      t(title()) + " · " + t("{distance} ernaast", { distance: format(km) }) +
      (round === targets.length && round > 1 ? " · " + t("Totaal {distance}", { distance: format(total) }) : "");
    el("answer").append(" · " + scoreLabel(km, help.hints, help.meta, help.steps));
    if (target && area.value) {
      const province = askProvince;
      const correct = province ? target.province! : target.country;
      const label = province ? t("Provincie") : t("Land");
      el("answer").append(" · " + (area.value === correct
        ? t("{label} goed! {correct}", { label, correct: areaName(correct) })
        : t("{label}: {correct} (jij koos {choice})", { label, correct: areaName(correct), choice: areaName(area.value) })));
    }
    if (radius()) {
      const size = format(radius());
      el("answer").append(" · " + (withinRadius(pin!, actual, radius())
        ? t("Binnen je cirkel van {size}", { size })
        : t("Buiten je cirkel van {size}", { size })));
    }
  });
  translatedText(guess, () =>
    round >= targets.length ? t("Terug naar start") : t("Volgende ronde"));
};

openPage().catch(() => {
  el("module").textContent = t("Dit onderdeel kon niet laden. Ga terug naar het menu en probeer opnieuw.");
});
