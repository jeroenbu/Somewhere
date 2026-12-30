import { soloOptions } from "./solo-setup.ts";
import { savedLists } from "./map-choice/index.ts";
import { areaKeys, choiceBounds, scaleBounds, continentAreas, everywhere, isTheme, knownLevel, myAreas, type Level } from "./map-choice/choice.ts";
import { menuGuide } from "./menu-guide.ts";
import { showUpdates } from "./updates.ts";
import { scoreLabel } from "./score.ts";
import { hideRecap, showRecap, type RecapRound } from "./recap.ts";
import { loadStartHistory, rememberStart, showStreet, checkQuota, hasStreet, prepareStreet, StreetError } from "./panorama.ts";
import { curatedKey } from "./game/version.ts";
import { startHints } from "./hints.ts";
import { dailyRandom, seededRandom, pickWorld, distance, curatedOrder, halfScoreOf, separationOf, listBounds, historyLimit, listCandidates, worldHalfScore, type Difficulty, type Point } from "./game/game.ts";
import { remember, worldPicker, worldTitle } from "./game/world.ts";
import { resolveRoads, type ListArea, loadSelection, pools, selectionAreas, weakest, worldAreas, type Place, type WorldArea } from "./game/locations.ts";
import { texel } from "./practice.ts";
import { openAtlas, previousVisits, saveVisit } from "./atlas.ts";
import { distanceText, t, localize, translatedText } from "./i18n/i18n.ts";

import { googleGuessMap, illustratedGuessMap, mapControls, type GuessMap } from "./guess-map.ts";
import { focusPool } from "./game/journeys.ts";
import { initSettings, openSettings, preferences } from "./settings/index.ts";
import { createFormats } from "./formats/index.ts";
import { decodeChallenge } from "./challenges/codes.ts";
import type { GameSettings } from "./scores/games.ts";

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
const played: RecapRound[] = [];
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

const comparison = document.createElement("div");
comparison.id = "comparison";
guess.before(comparison);
let curated: Place[] = [];

// What the chosen map gives away, so hints and zoom questions can skip it.
let known: Level = "world";
// Starting areas of the chosen country, region or list. Undefined for other maps.
let listPool: ListArea[] | undefined;
let bounds: ReturnType<typeof listBounds> | undefined;
// The miss that earns half the points in this game.
let halfScore = worldHalfScore;
// What is selected in the area editor, saved or not.
let ownKeys = new Set<string>();
let scaling = 0;
// Show the distance budgets of the chosen map before the game starts.
async function rescale() {
  const turn = ++scaling;
  const region = select("region");
  const keys = region === myAreas ? ownKeys.size ? ownKeys : undefined : areaKeys(region, savedLists());
  // Without the catalogue the previous distances stay. Starting a game reports the problem.
  try {
    const frame = scaleBounds(region) ?? (keys && scaleBounds(region, keys, await selectionAreas(keys)));
    if (turn === scaling) formats.scale(halfScoreOf(frame));
  } catch { /* Not available yet. */ }
}
let lists: ReturnType<typeof import("./areas.ts").areaLists> | undefined;
function loadLists() {
  const root = el("areas");
  if (!lists) {
    root.textContent = t("Gebieden laden…");
    lists = import("./areas.ts").then(module => module.areaLists(root,
      el("difficulty").querySelector("select")!, el("rounds") as HTMLSelectElement, manage, keys => {
        if (manage || keys.size === ownKeys.size && [...keys].every(key => ownKeys.has(key))) return;
        ownKeys = new Set(keys);
        void rescale();
      }))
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
let actual: Point, near: Point, pin: Point | undefined;
// Street View games go on the scoreboard, together with their settings.
let game: GameSettings | undefined;
let pano: string | undefined;
let usage: ReturnType<typeof startHints>;
let phase: "loading" | "guess" | "answer" = "loading";
let street: ReturnType<typeof showStreet> | undefined;
let map: GuessMap;
let unfold: () => void;
function home() {
  location.hash = "";
}
el("home").onclick = el("back").onclick = home;
async function openPage() {
  const root = el("module");
  el("back").hidden = !route;
  if (route === "reeks") {
    return (await import("./streak.ts")).openStreak(pick, preferences().largeMap);
  }
  if (manage) {
    el("start").hidden = el("areas").hidden = false;
    play.hidden = el("setup").hidden = true;
    const start = el("start");
    translatedText(start.querySelector("h1")!, () => t("Mijn gebieden"));
    translatedText(start.querySelector("p")!, () => t("Stel je eigen speelgebied samen uit landen, streken, plaatsen en buurten."));
    start.querySelector("p")!.after(el("areas"));
    await loadLists().catch(() => {});
    return;
  }
  if (daily || route === "waar" || route === "oefenen") {
    unfold = mapControls(preferences().largeMap, place, () => pin, () => origin);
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
    soloOptions(route === "waar" && !shared, useStreet, formats.setup, () => { void loadLists().catch(() => {}); }, () => { void rescale(); });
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
    case "metagids": return (await import("./learning/index.ts")).openGuide(root);
    case "atlas": return openAtlas(root);
    case "scores": return (await import("./scores/index.ts")).openScores(root);
    case "groep": return (await import("./group/group.ts")).openGroup(root);
    default:
      root.hidden = true;
      menuGuide(el("menu"), hasStreet);
      void showUpdates(el("menu"));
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
  el("hints").hidden = true;
  if (phase === "guess") retry(error);
  else retryNotice.textContent = error.message;
}
// A wrong stage takes the pin away. The arrow keys then start in the area just shown, and
// the pin still counts when time runs out.
const equator = { lat: 0, lng: 0 };
let origin: Point = equator;
let dropped: Point | undefined;
// The button works again at once after an answer. A second click may not answer the next stage too.
let settled = 0;
guess.addEventListener("keydown", event => { if (event.repeat && event.key === "Enter") event.preventDefault(); });
function place(p: Point) {
  if (phase !== "guess") return;
  pin = p;
  dropped = undefined;
  settled = 0;
  map.mark(p);
  formats.place(p);
  refreshGuess();
}
function refreshGuess() {
  if (phase !== "guess") return;
  const disabled = !pin || !formats.ready();
  // Switching off the button would leave the keyboard nowhere.
  if (disabled && document.activeElement === guess) el("map").focus({ preventScroll: true });
  guess.disabled = disabled;
  translatedText(guess, () => formats.action() ?? t(guess.disabled ? "Kies een plek op de kaart" : "Bevestig mijn gok"));
}
async function next() {
  phase = "loading";
  guess.disabled = true;
  retryNotice.textContent = "";
  const random = shared ? seededRandom(shared[round].id) : daily ? dailyRandom(today) : Math.random;
  if (useStreet && listPool) {
    curated = await resolveRoads(listCandidates(listPool, recent, random, targets.slice(0, round)), recent, random)
      .catch(() => { throw new StreetError(t("De gebieden konden niet laden.")); });
  }
  const target = shared ? () => shared![round] : daily ? (tried: WorldArea[]) => pickWorld(worldAreas, [], "mixed", tried, random)
    : select("region") === weakest ? (tried: WorldArea[]) => pick(tried, focus)
    : continentAreas(select("region")) ? (tried: WorldArea[]) => pick(tried, continentAreas(select("region")))
    : select("region") === everywhere ? pick : curated;
  if (!daily && !shared) await formats.prepare();
  const start = useStreet ? await prepareStreet(target, true, random, daily || !!shared, undefined, separationOf(halfScore)) : undefined;
  // Keep the previous answer and its inputs intact until the next lookup succeeds.
  pin = dropped = undefined;
  origin = equator;
  hideRecap();
  comparison.replaceChildren();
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
    actual = near = texel;
    map ??= illustratedGuessMap(el("map"), place);
  } else {
    map ??= googleGuessMap(el("map"), place);
    actual = start.actual;
    pano = start.pano;
    near = start.near ?? start.area ?? start.place!;
    rememberStart({ near, pano, actual });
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
  }
  map.start(bounds);
  usage = startHints(el("hints"), targets[round], known);
  if (start) {
    if (street) street.restart(start.pano);
    else street = showStreet(el("street"), start.pano, cost => usage.step(cost), el("hints"), viewerFailed, select("movement"));
  }
  phase = "guess";
  if (!daily && !shared) formats.begin(targets[round] ?? {
    ...texel, country: "Nederland", province: "Noord-Holland", title: "Texel", clue: "",
  }, actual, () => submit(true), known, {
    refresh: refreshGuess,
    zoom(area, keepPin) {
      if (!keepPin) {
        dropped = pin;
        pin = undefined;
        map.mark(undefined);
        if (area) origin = { lat: (area.south + area.north) / 2,
          lng: ((area.west + (area.east - area.west + 360) % 360 / 2 + 540) % 360) - 180 };
      }
      if (area) map.zoom(area, keepPin);
    },
  });
}
play.onclick = async () => {
  formats.prepareClock();
  today = new Date();
  distances.length = played.length = 0;
  targets = new Array(1);
  play.disabled = true;
  el("settings").inert = true;
  el("error").textContent = "";
  try {
    if (useStreet) {
      const region = select("region");
      const keys = areaKeys(region, savedLists());
      if (!keys && region.startsWith("L:")) throw new StreetError(t("Gebied niet beschikbaar"));
      const level = el("difficulty").querySelector("select")!.value as Difficulty;
      const selection: Awaited<ReturnType<typeof loadSelection>> & { name?: string } | undefined = await (region === myAreas ? loadLists().then(lists => lists.selection())
        : keys ? loadSelection(keys, level) : undefined)?.catch(() => {
        throw new StreetError(t("De gebieden konden niet laden."));
      });
      listPool = selection?.pool;
      known = shared || daily ? "world" : knownLevel(region, selection?.all);
      const personal = region === weakest;
      if (personal) {
        const { practiceCountries } = await loadLearning();
        focus = focusPool(worldAreas, practiceCountries(), level);
      }
      const count = shared?.length ?? (daily ? 1 : Number(select("rounds")));
      if (listPool && !listPool.length)
        throw new StreetError(region === myAreas ? t("Kies een ander niveau of voeg gebieden toe.")
          : t("Hier zijn geen startplekken op dit niveau. Kies een ander niveau."));
      // Frame the whole choice: places missing on this level would give away the rest.
      bounds = choiceBounds(region) ?? (selection && listBounds(selection.all));
      scaling++;
      halfScore = halfScoreOf(scaleBounds(region, region === myAreas ? ownKeys : keys, selection?.all));
      formats.scale(halfScore);
      targets = new Array(count);
      const movement = select("movement") as GameSettings["movement"];
      game = { id: crypto.randomUUID(), kind: shared ? "shared" : daily ? "daily" : "solo", rounds: count, movement,
        ...!shared && !daily && {
          map: region, mapName: selection?.name || el("region").textContent || region,
          level: isTheme(region) ? undefined : level, ...formats.chosen(), halfScore: halfScore === worldHalfScore ? undefined : halfScore,
        } };
      if (listPool || isTheme(region)) recent = recentTitles();
      if (isTheme(region)) curated = curatedOrder(pools[region], recent);
    }
    await next();
  } catch (error) {
    fail(error);
  }
};
// The second half of a double click on the final guess would skip the result.
guess.onclick = event => { if (phase !== "answer" || event.detail < 2) submit(false); };
function submit(expired: boolean) {
  if (expired && phase !== "guess") return;
  if (phase === "answer") {
    if (round >= targets.length) home();
    else next().catch(retry);
    return;
  }
  if (phase !== "guess" || !expired && (!pin || performance.now() < settled)) return;
  if (!expired && !daily && !shared && !formats.submit(pin!)) {
    settled = performance.now() + 500;
    return;
  }
  if (!pin && dropped) map.mark(pin = dropped);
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
  const help = usage();
  // A Street View round without a guess still counts on the scoreboard.
  if (pin || game) saveVisit({
    world: world && { place: world.title, country: world.country },
    title: title(), near: { lat: near.lat, lng: near.lng },
    guess: pin, km: pin && km, ...help, individual: useStreet,
    ...game && { game: { ...game, round }, pano, clue: target?.clue, province: target?.province, regionNames: target?.regionNames, stages: formats.stages() },
  });
  unfold();
  played.push({ title: () => t(title()), actual, pin, km: pin && km, ...help, halfScore });
  // The last round of a longer game shows the whole game on the map.
  const select = round === targets.length && round > 1 ? map.overview(played) : undefined;
  if (!select) map.reveal(actual, pin, expired);
  const current = round;
  showRecap(played, targets.length, () => !useStreet ? t("Oefenronde") : daily ? t("De plek van vandaag")
    : t("Ronde {round} / {total}", { round: current, total: targets.length }), select);
  const last = round === targets.length;
  const result = { title: title(), km, hints: help.hints, steps: help.steps, jumpCost: help.jumpCost, halfScore, last, missed: !pin };
  if (!daily && !shared) formats.finish(result);
  if (last && useStreet && (daily || shared)) {
    const code = challenge ?? "daily:" + today.toISOString().slice(0, 10);
    void import("./challenges/index.ts").then(module => module.showComparison(comparison, code, distances))
      .catch(() => { comparison.textContent = t("Dit onderdeel kon niet laden. Ga terug naar het menu en probeer opnieuw."); });
  }
  localize(el("answer"), () => {
    el("answer").textContent =
      t(title()) + " · " + (pin ? t("{distance} ernaast", { distance: distanceText(km) }) : t("Tijd voorbij")) +
      (round === targets.length && round > 1 && distances.length === round ? " · " + t("Totaal {distance}", { distance: distanceText(total) }) : "");
    el("answer").append(" · " + (pin ? scoreLabel(km, help.hints, false, help.steps, help.jumpCost, halfScore) : t("Geen gok · 0 punten")));
  });
  translatedText(guess, () =>
    round >= targets.length ? t("Terug naar start") : t("Volgende ronde"));
}

openPage().catch(() => {
  el("module").textContent = t("Dit onderdeel kon niet laden. Ga terug naar het menu en probeer opnieuw.");
});
