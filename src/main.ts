import { answerOptions, blind, soloOptions, usesLists } from "./solo-setup.ts";
import { menuGuide } from "./menu-guide.ts";
import { scoreLabel } from "./score.ts";
import { loadStartHistory, rememberStart, showStreet, checkQuota, hasStreet, prepareStreet, StreetError } from "./panorama.ts";
import { curatedKey } from "./game/version.ts";
import { startHints } from "./hints.ts";
import { dailyRandom, seededRandom, pickWorld, distance, curatedOrder, listBounds, historyLimit, listCandidates, withinRadius, type Difficulty, type Point } from "./game/game.ts";
import { areaName, remember, worldPicker, worldTitle } from "./game/world.ts";
import { resolveRoads, type ListArea, pools, worldAreas, type Place, type WorldArea } from "./game/locations.ts";
import { texel } from "./practice.ts";
import { openAtlas, previousVisits, saveVisit } from "./atlas.ts";
import { locale, t, localize, translatedText } from "./i18n/i18n.ts";

import { googleGuessMap, illustratedGuessMap, mapControls, type GuessMap } from "./guess-map.ts";
import { focusPool, revisits } from "./game/journeys.ts";
import { initSettings, openSettings, preferences } from "./settings/index.ts";
import { createFormats, learningCountry } from "./formats/index.ts";
import { decodeChallenge } from "./challenges/codes.ts";

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  const register = () => {
    void navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch(() => { /* Online play remains available. */ });
  };
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}
await initSettings(loadStartHistory);
const [route, query] = location.hash.slice(1).split("?");
const challenge = route === "waar" ? new URLSearchParams(query).get("challenge") : null;
let shared: WorldArea[] | undefined;
const distances: number[] = [];
let today = new Date();
let focus = worldAreas;
const formats = createFormats();
async function loadLearning() {
  const learning = await import("./learning/index.ts");
  await learning.prepareAtlas();
  return learning;
}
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
const revisit = () => select("region") === "Herken de plek";

const comparison = document.createElement("div");
comparison.id = "comparison";
guess.before(comparison);
let curated: Place[] = [];

let askProvince = false;
let listPool: ListArea[] = [];
let bounds: ReturnType<typeof listBounds> | undefined;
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
let map: GuessMap;
let unfold: () => void;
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
    unfold = mapControls(preferences().largeMap, place, () => pin);
    if (challenge !== null) {
      el("settings").hidden = true;
      translatedText(el("start").querySelector("h1")!, () => t("Gedeelde reis"));
      try { shared = decodeChallenge(challenge); }
      catch {
        play.hidden = true;
        el("start").hidden = false;
        translatedText(el("start").querySelector("p")!, () => t("Ongeldige reiscode."));
        return;
      }
      translatedText(el("start").querySelector("p")!, () => hasStreet
        ? t("Je speelt {n} rondes met dezelfde startpunten als je vrienden.", { n: shared!.length })
        : t("Voor Street View heb je een Google-sleutel nodig. Je kunt nu al de oefenronde spelen."));
    }
    if (daily) {
      el("settings").hidden = true;
      translatedText(el("start").querySelector("h1")!, () => t("De plek van vandaag"));
      translatedText(el("start").querySelector("p")!, () => hasStreet
        ? t("Elke dag dezelfde startplek voor iedereen. Starten telt als één Street View-ronde.")
        : t("Voor de dagplek heb je een Street View-sleutel nodig. Je kunt wel oefenen met de illustratie."));
    }
    el("start").hidden = false;
    soloOptions(route === "waar" && !shared, useStreet, formats.setup, () => { void loadLists().catch(() => {}); });
    if (route === "oefenen") {
      formats.setup(el("settings"));
      play.click();
    }
    return;
  }
  root.hidden = false;
  switch (route) {
    case "instellingen": return openSettings(root);
    case "uitdaging": return (await import("./challenges/index.ts")).openChallenges(root);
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
  formats.dispose();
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
  formats.dispose();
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
  map.mark(p, radius());
}
el("radius").onchange = () => {
  if (pin) place(pin);
};
async function next() {
  phase = "loading";
  guess.disabled = true;
  retryNotice.textContent = "";
  const random = shared ? seededRandom(shared[round].id) : daily ? dailyRandom(today) : Math.random;
  if (useStreet && usesLists(select("region"))) {
    curated = await resolveRoads(listCandidates(listPool, recent, random, targets.slice(0, round)), recent, random)
      .catch(() => { throw new StreetError(t("De gebieden konden niet laden.")); });
  }
  const target = shared ? () => shared![round] : daily ? (tried: WorldArea[]) => pickWorld(worldAreas, [], "mixed", tried, random)
    : select("region") === "Gericht oefenen" ? (tried: WorldArea[]) => pick(tried, focus)
    : select("region") === "Wereld" ? pick : curated;
  const start = useStreet ? await prepareStreet(target, true, random, daily || !!shared || revisit()) : undefined;
  // Keep the previous answer and its inputs intact until the next lookup succeeds.
  pin = undefined;
  comparison.replaceChildren();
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
    map ??= illustratedGuessMap(el("map"), place);
  } else {
    map ??= googleGuessMap(el("map"), place);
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
      if (!revisit()) rememberPlace(start.place);
    }
  }
  map.start(blind() ? "Wereld" : select("region"), blind() ? undefined : bounds);
  usage = startHints(el("hints"), targets[round], askProvince ? "Nederland" : select("region"));
  if (start) {
    if (street) street.restart(start.pano);
    else street = showStreet(el("street"), start.pano, () => usage.step(), el("hints"), viewerFailed, select("movement"), revisit() ? 180 : 0);
  }
  phase = "guess";
  if (!daily && !shared) formats.begin(targets[round] ?? {
    ...texel, country: "Nederland", province: "Noord-Holland", title: "Texel", clue: "",
  }, actual, () => submit(true));
}
play.onclick = async () => {
  today = new Date();
  distances.length = 0;
  targets = new Array(1);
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
      const personal = region === "Gericht oefenen";
      if (personal) {
        const { practiceCountries } = await loadLearning();
        focus = focusPool(worldAreas, practiceCountries(), el("difficulty").querySelector("select")!.value as Difficulty);
      }
      const pool = custom ? listPool : personal || revisit() ? worldAreas : pools[region];
      let count = shared?.length ?? (daily ? 1 : Number(select("rounds")));
      if (revisit()) {
        try { curated = revisits(localStorage); } catch { curated = []; }
        if (!curated.length) throw new StreetError(t("Speel eerst een Street View-ronde om een plek te kunnen herkennen."));
        count = Math.min(count, curated.length);
      }
      if (custom && !pool.length)
        throw new StreetError(t("Kies een ander niveau of voeg gebieden toe."));
      bounds = selection?.restricted() ? listBounds(listPool) : undefined;
      targets = new Array(count);
      if (region !== "Wereld" && !personal && !revisit()) {
        recent = recentTitles();
        if (!custom) curated = curatedOrder(pool, recent);
      }
      const singleArea = custom && new Set(listPool.map(p => province ? p.province : p.country)).size === 1;
      answerOptions(area, pool, province, blind() || revisit() || singleArea);
    }
    await next();
  } catch (error) {
    fail(error);
  }
};
guess.onclick = () => submit(false);
function submit(expired: boolean) {
  if (expired && phase !== "guess") return;
  if (phase === "answer") {
    if (round >= targets.length) home();
    else next().catch(retry);
    return;
  }
  if (phase !== "guess" || (!expired && (!pin || (!daily && !shared && !formats.submit(pin))))) return;
  el("hints").hidden = true;
  street?.stopTracking();
  phase = "answer";
  guess.disabled = false;
  round++;
  const km = pin ? distance(pin, actual) : 0;
  if (pin) distances.push(km);
  total += km;
  const target = targets[round - 1];
  const world = target && "continent" in target ? target as WorldArea : (target as ListArea)?.foreign;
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
  if (pin) saveVisit({
    world: world && { place: world.title, country: world.country },
    title: title(), actual: { lat: actual.lat, lng: actual.lng },
    guess: pin, km, note: observation, ...help, individual: useStreet,
  });
  unfold();
  map.reveal(actual, pin);
  const last = round === targets.length;
  const result = { title: title(), km, hints: help.hints, steps: help.steps, last, missed: !pin };
  if (!daily && !shared) formats.finish(result);
  if (last && useStreet && (daily || shared)) {
    const code = challenge ?? "daily:" + today.toISOString().slice(0, 10);
    void import("./challenges/index.ts").then(module => module.showComparison(comparison, code, distances))
      .catch(() => { comparison.textContent = t("Dit onderdeel kon niet laden. Ga terug naar het menu en probeer opnieuw."); });
  }
  const clues = el("clue") as HTMLDetailsElement;
  clues.querySelector(".explanation")?.remove();
  const box = document.createElement("div");
  box.className = "explanation";
  clues.append(box);
  const country = target ? learningCountry(target) : "NL";
  clues.ontoggle = () => {
    if (!clues.open || !country) return;
    clues.ontoggle = null;
    void loadLearning().then(module => module.explain(box, country)).catch(() => box.remove());
  };
  localize(el("answer"), () => {
    el("answer").textContent =
      t(title()) + " · " + (pin ? t("{distance} ernaast", { distance: format(km) }) : t("Tijd voorbij")) +
      (round === targets.length && round > 1 && distances.length === round ? " · " + t("Totaal {distance}", { distance: format(total) }) : "");
    el("answer").append(" · " + (pin ? scoreLabel(km, help.hints, help.meta, help.steps) : t("Geen gok · 0 punten")));
    if (target && area.value) {
      const province = askProvince;
      const correct = province ? target.province! : target.country;
      const label = province ? t("Provincie") : t("Land");
      el("answer").append(" · " + (area.value === correct
        ? t("{label} goed! {correct}", { label, correct: areaName(correct) })
        : t("{label}: {correct} (jij koos {choice})", { label, correct: areaName(correct), choice: areaName(area.value) })));
    }
    if (pin && radius()) {
      const size = format(radius());
      el("answer").append(" · " + (withinRadius(pin!, actual, radius())
        ? t("Binnen je cirkel van {size}", { size })
        : t("Buiten je cirkel van {size}", { size })));
    }
  });
  translatedText(guess, () =>
    round >= targets.length ? t("Terug naar start") : t("Volgende ronde"));
}

openPage().catch(() => {
  el("module").textContent = t("Dit onderdeel kon niet laden. Ga terug naar het menu en probeer opnieuw.");
});
