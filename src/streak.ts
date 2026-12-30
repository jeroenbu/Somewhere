import { countryGuess, insideArea, type Point } from "./game/game.ts";
import { loadNetherlands, loadRegions, worldAreas, type WorldArea } from "./game/locations.ts";
import { areaName, remember, worldTitle } from "./game/world.ts";
import { localize, locale, t, translatedText, translateMarkup } from "./i18n/i18n.ts";
import { hasStreet, prepareStreet, rememberStart, showStreet, StreetError } from "./panorama.ts";
import { googleGuessMap, mapControls, type GuessMap } from "./guess-map.ts";
import { explainChoice, movementHelp } from "./choice-help.ts";
import { recordKey } from "./settings/keys.ts";
import { saveVisit } from "./atlas.ts";
import { hideRecap, showStreakRecap } from "./recap.ts";
import type { GameSettings } from "./scores/games.ts";

export function openStreak(pick: (tried: WorldArea[]) => WorldArea, large: boolean) {
  const el = (id: string) => document.getElementById(id)!;
  const play = el("play") as HTMLButtonElement;
  const guess = el("guess") as HTMLButtonElement;
  const movement = el("movement") as HTMLSelectElement;
  const settings = el("settings");
  const start = el("start");
  translatedText(start.querySelector("h1")!, () => t("Landenreeks"));
  translatedText(start.querySelector("p")!, () => t("Raad het land van de startplek. Eén fout beëindigt je reeks. Elke nieuwe plek gebruikt één Street View-ronde."));
  settings.replaceChildren(el("difficulty"), movement.closest("label")!);
  // Replace the points label, including its original translation binding.
  const walk = new Option("", "walk");
  walk.selected = movement.value === "walk";
  movement.options[0].replaceWith(walk);
  translatedText(walk, () => t("Vrij rondlopen"));
  explainChoice(movement, value => value === "walk" ? "explore" : movementHelp(value));
  start.hidden = false;
  settings.hidden = play.hidden = !hasStreet;
  el("setup").hidden = hasStreet;
  if (!hasStreet) {
    translatedText(el("error"), () => t("Voor de landenreeks heb je een Street View-sleutel nodig."));
    return;
  }
  translatedText(play, () => t("Start een potje"));
  const choice = document.createElement("label");
  choice.innerHTML = 'Land<select id="country"></select>';
  translateMarkup(choice);
  el("shortcuts").before(choice);
  const country = choice.querySelector("select")!;
  const options = [...new Set(worldAreas.map(area => area.country))];
  localize(country, () => {
    const current = country.value;
    country.replaceChildren(new Option(t("Geen keuze"), ""));
    for (const id of options.sort((a, b) => areaName(a).localeCompare(areaName(b), locale)))
      country.add(new Option(areaName(id), id));
    country.value = current;
  });
  let run = 0, best = 0;
  try {
    const saved = Number(localStorage.getItem(recordKey));
    if (Number.isSafeInteger(saved) && saved > 0) best = saved;
  } catch { /* Keep the record in memory. */ }

  let target: WorldArea;
  let actual: Point, near: Point;
  let pano: string;
  let game: GameSettings;
  let pin: Point | undefined;
  let map: GuessMap;
  let viewer: ReturnType<typeof showStreet> | undefined;
  let boundaries: Awaited<ReturnType<typeof loadRegions>>;
  let dutch: Awaited<ReturnType<typeof loadNetherlands>>;
  let phase: "start" | "loading" | "guess" | "correct" | "lost" = "start";
  const unfold = mapControls(large, place, () => pin);
  const board = document.createElement("div");
  board.className = "score";
  settings.before(board);
  function figure(label: string, value: number) {
    const box = document.createElement("span");
    const number = document.createElement("b");
    number.textContent = String(value);
    box.append(label + " ", number);
    return box;
  }
  function render() {
    // Large on the start page, where a zero says nothing. In the header while playing.
    const playing = start.hidden;
    const streak = figure(t("Reeks"), run), record = figure(t("Record"), best);
    board.replaceChildren(...(run ? [streak] : []), ...(best ? [record] : []));
    el("status").classList.add("score");
    el("status").replaceChildren(...(playing ? [streak, " ", record] : []));
    choice.hidden = el("hints").hidden = phase !== "guess";
    guess.disabled = phase === "loading" || (phase === "guess" && !country.value);
    guess.textContent = t(phase === "guess" ? "Bevestig mijn gok" : phase === "correct" ? "Volgende ronde"
      : phase === "lost" ? "Nieuwe reeks" : "Laden…");
    el("answer").textContent = phase === "lost" || phase === "correct"
      ? t(phase === "lost" ? "Reeks voorbij" : "Goed geraden") + " · " + worldTitle(target)
      : phase === "guess" && !country.value
        ? t(pin ? "Kies een speelbaar land. Zoom in of gebruik de lijst." : "Kies een land op de kaart of uit de lijst.") : "";
  }
  function place(point: Point) {
    if (phase !== "guess") return;
    pin = point;
    // Use the panorama boundaries. An ocean click clears any previous choice.
    country.value = boundaries.find(area => insideArea(area, point))?.country
      ?? (dutch.some(area => insideArea(area, point)) ? "NL" : "");
    map.mark(country.value ? point : undefined);
    render();
  }
  country.onchange = () => {
    pin = undefined;
    map.mark(undefined);
    render();
  };
  function setup(message = "") {
    viewer?.close();
    viewer = undefined;
    phase = "start";
    hideRecap();
    el("game").hidden = true;
    start.hidden = false;
    settings.inert = play.disabled = false;
    el("error").textContent = message;
    render();
  }
  async function next() {
    if (phase === "loading") return;
    phase = "loading";
    settings.inert = play.disabled = true;
    el("error").textContent = "";
    render();
    try {
      boundaries ??= await loadRegions();
      dutch ??= await loadNetherlands();
      const scene = await prepareStreet(pick, true, Math.random, false, (code, point) =>
        code === "NL" ? dutch.some(area => insideArea(area, point))
          : boundaries.some(area => area.country === code && insideArea(area, point)));
      start.hidden = true;
      el("game").hidden = false;
      hideRecap();
      country.value = "";
      pin = undefined;
      map ??= googleGuessMap(el("map"), place);
      map.start();
      unfold();
      if (viewer) viewer.restart(scene.pano);
      else viewer = showStreet(el("street"), scene.pano, undefined, el("hints"), reason => setup(reason.message), movement.value);
      target = scene.area!;
      actual = scene.actual;
      near = scene.near ?? target;
      pano = scene.pano;
      // A streak that continues after an interruption stays one game, even with other settings.
      game = { id: run ? game.id : crypto.randomUUID(), kind: "streak", movement: movement.value as GameSettings["movement"],
        level: el("difficulty").querySelector("select")!.value as GameSettings["level"] };
      remember(target);
      rememberStart({ near, pano, actual });
      phase = "guess";
      render();
    } catch (reason) {
      setup(reason instanceof StreetError ? reason.message : t("De gebieden konden niet laden."));
    }
  }
  play.onclick = next;
  guess.onclick = () => {
    if (phase === "correct") return void next();
    if (phase === "lost") {
      run = 0;
      return setup();
    }
    if (phase !== "guess" || !country.value) return;
    const result = countryGuess(run, best, country.value, target.country);
    const area = target, answer = country.value;
    saveVisit({
      title: worldTitle(target), world: { place: target.title, country: target.country }, near: { lat: near.lat, lng: near.lng }, guess: pin,
      correct: result.correct, answer: country.value, pano, clue: target.clue, province: target.province, regionNames: target.regionNames, game: { ...game, round: run + 1 },
    });
    run = result.length;
    best = result.best;
    try {
      const other = Number(localStorage.getItem(recordKey));
      if (Number.isSafeInteger(other)) best = Math.max(best, other);
      localStorage.setItem(recordKey, String(best));
    } catch { /* Session only. */ }
    phase = result.correct ? "correct" : "lost";
    viewer?.stopTracking();
    map.reveal(actual, pin);
    unfold();
    render();
    showStreakRecap(() => worldTitle(area), result.correct, result.length, () => areaName(answer));
  };
  localize(el("status"), render);
}
