import { countdown } from "../countdown.ts";
import { explainChoice } from "../choice-help.ts";
import { continents, worldAreas, type Place } from "../game/locations.ts";
import { worldHalfScore, type Point } from "../game/game.ts";
import { areaName } from "../game/world.ts";
import { distanceText as km, locale, localize, regionName, t, translatedText } from "../i18n/i18n.ts";
import { hintCount, scoreLabel } from "../score.ts";
import { label, type Label } from "./labels.ts";
import type { Level } from "../map-choice/choice.ts";
import { hasOutlines, loadOutlines, placeOf, stageBounds, type PinPlace } from "./pin-place.ts";
import { budgetFor, countryCode, regionLabel, attempts, FormatRound, heat, rightAnswer, totals, zoomQuestions, type Result, type Mode, type Stage } from "./rules.ts";
import "./style.css";

const countries = new Map(worldAreas.map(area => [area.country, area.continent]));
function name(key: string) {
  return Object.hasOwn(continents, key) ? t(continents[key as keyof typeof continents]) : areaName(key);
}

function setting(parent: HTMLElement, key: Label, values: string[], title: (value: string) => string) {
  const wrapper = document.createElement("label");
  const caption = document.createElement("span");
  translatedText(caption, () => label(key));
  const select = document.createElement("select");
  select.id = "format-" + key;
  for (const value of values) {
    const option = new Option("", value);
    translatedText(option, () => title(value));
    select.add(option);
  }
  wrapper.append(caption, select);
  parent.append(wrapper);
  return select;
}

// What the zoom challenge asks of the map: another look at the button, or a view of the
// place just found. A pin in the wrong place goes away.
export type StageMap = {
  refresh: () => void;
  zoom: (bounds: ReturnType<typeof stageBounds>, keepPin: boolean) => void;
};

export function createFormats() {
  const settings = document.createElement("details");
  settings.className = "formats";
  const summary = document.createElement("summary");
  settings.append(summary);
  const mode = setting(settings, "mode", ["classic", "temperature", "zoom"], value => label(value as Mode));
  const timer = setting(settings, "timer", ["0", "30", "60", "120", "300"], value => +value ? value + " s" : label("off"));
  // The options are named after their distance on the World map, see budgetFor.
  let halfScore = worldHalfScore;
  const budgetKm = (worldKm = +budget.value) => worldKm && budgetFor(worldKm, halfScore);
  const budget = setting(settings, "budget", ["0", "100", "500", "1000", "5000", "20000"], value => +value ? km(budgetKm(+value)) : label("off"));
  explainChoice(mode, value => value as Mode, () => ({ attempts }));
  explainChoice(timer, "timer");
  explainChoice(budget, "budget", () => {
    const example = budgetKm(Number(budget.value) || 500);
    const miss = budgetKm(80);
    return { budget: km(example), miss: km(miss), left: km(example - miss) };
  });
  function describe() {
    summary.textContent = [label("mode"), label(mode.value as Mode), +timer.value && timer.value + " s",
      +budget.value && km(budgetKm())].filter(Boolean).join(" · ");
  }
  settings.onchange = describe;
  localize(settings, describe);
  // Points and budget stay in proportion to the chosen map.
  function scale(next: number) {
    if (next === halfScore) return;
    halfScore = next;
    for (const option of budget.options) if (+option.value) option.textContent = km(budgetKm(+option.value));
    // Updates the explanation and the summary.
    budget.dispatchEvent(new Event("change", { bubbles: true }));
  }
  const panel = document.createElement("div");
  panel.className = "format-round";
  const results = document.createElement("div");
  results.className = "format-results";
  const clock = countdown();
  // Load the outlines before the clock starts to run. The detailed atlas knows the small countries.
  async function prepare() {
    if (mode.value !== "zoom") return;
    await Promise.all([
      !hasOutlines() && loadOutlines().catch(() => { /* The coarse map then serves. */ }),
      import("../learning/detail.ts").then(({ prepareAtlas }) => prepareAtlas()).catch(() => {}),
    ]);
  }
  function prepareClock() {
    if (+timer.value) clock.prepare();
  }
  const status = document.createElement("span");
  // For screen readers: each result once and in words. The visible texts repeat it.
  const news = document.createElement("div");
  news.className = "format-news";
  news.setAttribute("role", "status");
  // What the player needs to know now, in large letters above the button.
  const stage = document.createElement("div");
  stage.className = "format-stage";
  const banner = document.createElement("div");
  banner.className = "format-banner";
  banner.setAttribute("aria-hidden", "true");
  let pin: Point | undefined, under: PinPlace = {}, solution: PinPlace = {};
  let view: StageMap | undefined;
  let loading = false, turn = 0, hide: number | undefined;
  const rows: Result[] = [];
  const details: (() => string)[] = [];
  let round: FormatRound | undefined;
  let spot: Place | undefined;
  let interval: number | undefined;
  let deadline = 0;
  let expired = false;
  let tick = () => {};

  function dispose() {
    window.clearInterval(interval);
    clock.hide();
    banner.remove();
    deadline = 0;
    loading = false;
    turn++;
    round = undefined;
    panel.replaceChildren();
  }

  function balance(history = rows) {
    if (!+budget.value) return "";
    const { remaining } = totals(history, budgetKm());
    if (remaining === null) return label("failed");
    return label(remaining < 0 ? "over" : "remaining") + " " + km(Math.abs(remaining));
  }

  function renderStatus() {
    const parts = [balance()];
    if (round?.mode === "temperature") {
      parts.push(label("attempts") + " " + (round.guesses.length + 1) + "/" + attempts, label("first"));
    }
    if (loading) parts.push(label("loading"));
    if (round?.mode === "zoom") {
      parts.push(...round.choices.map((_, i) => stageResult(i)));
      if (!round.current) parts.push(label("exact"));
    }
    status.textContent = parts.filter(Boolean).join(" · ");
    if (loading) news.textContent = label("loading");
  }
  localize(status, renderStatus);

  const stageName = ({ level }: { level: Stage }) =>
    label(level === "region" ? regionLabel(solution.country) : level);
  const placeName = (level: Stage, spot: PinPlace) => {
    const value = spot[level];
    return !value ? "" : level === "region" ? regionName(spot.regionNames) ?? t(value) : name(value);
  };
  const chosen: PinPlace[] = [];
  const isRight = (i: number) => rightAnswer(round!.questions[i], round!.choices[i]);
  function stageResult(i: number) {
    const { level } = round!.questions[i];
    return (isRight(i) ? "✓ " : "✗ ") + stageName({ level }) + ": " + placeName(level, solution);
  }
  // A pin only answers a stage within what is known by then, so Limburg in Belgium
  // cannot pass for the one in the Netherlands.
  function answers(level: Stage) {
    if (level !== "continent" && under.continent !== solution.continent) return false;
    if (level === "region" && under.country !== solution.country) return false;
    return !!under[level];
  }
  const ready = () => !loading && (!round?.current || !!pin && answers(round.current.level));

  function prompt(level: Stage) {
    // Outside the known part of the map, say where to look.
    const inside = under.country === solution.country || level === "country" && under.continent === solution.continent;
    if (pin && level !== "continent" && under.country && !inside) return label("pinWithin", placeName(level === "country" ? "continent" : "country", solution));
    return label(level === "continent" ? "pinContinent" : level === "country" ? "pinCountry" : "pinRegion");
  }

  function ask() {
    renderStatus();
    const question = round?.current;
    const text = question && [stageName(question), ready() ? placeName(question.level, under) : prompt(question.level)];
    // Rewriting the same text would make a screen reader repeat it for every step of the pin.
    if (text && text.join() === Array.from(stage.children, row => row.textContent).join()) return;
    stage.replaceChildren();
    stage.classList.toggle("found", !!question && ready());
    stage.classList.remove("heat");
    stage.setAttribute("aria-live", "polite");
    if (!question) return;
    const { level } = question;
    const caption = document.createElement("small"), value = document.createElement("strong");
    translatedText(caption, () => stageName(question));
    translatedText(value, () => ready() ? placeName(level, under) : prompt(level));
    stage.append(caption, value);
  }

  // Large on the screen for a moment, and in words for screen readers.
  function announce(kind: string, title: () => string, detail: () => string, spoken: () => string) {
    const heading = document.createElement("b"), note = document.createElement("span");
    translatedText(heading, title);
    translatedText(note, detail);
    translatedText(news, spoken);
    banner.className = "format-banner " + kind;
    banner.replaceChildren(heading, note);
    // Start the animation again when the next message follows quickly.
    banner.remove();
    document.getElementById("game")?.append(banner);
    window.clearTimeout(hide);
    hide = window.setTimeout(() => banner.remove(), 3500);
  }

  // The first guess has nothing to compare with, so it only tells how warm it is.
  function showTemperature() {
    const { feedback, guesses } = round!;
    const warmth = heat(guesses.at(-1)!, halfScore), count = guesses.length;
    const first = feedback === "first";
    const title = () => first ? label(warmth) : label(feedback) + (feedback === "equal" ? "" : "!");
    const detail = () => first ? label("again") : label("now", label(warmth).toLocaleLowerCase(locale));
    // The number keeps two equal results apart.
    announce(first ? warmth : feedback, title, detail, () => label("attempts") + " " + count + ". " + title() + " " + detail());
    const caption = document.createElement("small"), value = document.createElement("strong");
    translatedText(caption, () => label("attempts") + " " + count);
    translatedText(value, () => first ? label(warmth) : label(feedback) + " · " + label(warmth).toLocaleLowerCase(locale));
    stage.classList.add("found", "heat");
    stage.removeAttribute("aria-live");
    stage.replaceChildren(caption, value);
  }

  function place(point: Point) {
    pin = point;
    banner.remove();
    if (!round?.current) return;
    under = placeOf(point, solution);
    ask();
  }

  // Locks in the place under the pin and shows whether it was right.
  function answerStage() {
    const { level } = round!.current!;
    const guess = under, i = round!.choices.length;
    if (!round!.choose(guess[level]!)) return;
    chosen[i] = guess;
    const right = isRight(i), last = !round!.current;
    announce(right ? "right" : "wrong", () => stageName({ level }) + ": " + placeName(level, solution),
      () => (right ? "✓ " : "✗ ") + (right ? label("right") : label("wrong", placeName(level, guess))),
      () => [stageName({ level }) + ": " + placeName(level, solution) + ".", right ? label("right") : label("wrong", placeName(level, guess)) + ".",
        last && label("exact")].filter(Boolean).join(" "));
    if (!right) pin = undefined;
    view?.zoom(stageBounds(level, solution), right);
    ask();
    view?.refresh();
  }

  function begin(target: Place, actual: Point, timeout: () => void, known: Level = "world", map?: StageMap) {
    spot = target;
    view = map;
    pin = undefined;
    under = {};
    if (!panel.isConnected) setup(document.getElementById("settings")!);
    dispose();
    expired = false;
    results.classList.remove("time-up");
    localize(results, () => results.replaceChildren());
    function start() {
      // Also forget how to translate the last result: it would name the new answer.
      translatedText(news, () => "");
      panel.replaceChildren(status, stage, news);
      const zooming = mode.value === "zoom";
      // Without outlines a pin finds its country but no region.
      const questions = zooming ? zoomQuestions(target, countries, known).filter(({ level }) => level !== "region" || hasOutlines()) : [];
      round = new FormatRound(mode.value as Mode, actual, questions);
      chosen.length = 0;
      const country = zooming ? countryCode(target, countries) : undefined;
      solution = { country, continent: country && countries.get(country), region: target.province, regionNames: target.regionNames };
      if (pin && round.current) under = placeOf(pin, solution);
      ask();
      view?.refresh();
      if (+timer.value) {
        (document.querySelector(".round-info") ?? panel).append(clock.root);
        deadline = Date.now() + Number(timer.value) * 1000;
        tick = () => {
          if (!deadline) return;
          const seconds = Math.ceil((deadline - Date.now()) / 1000);
          clock.update(seconds);
          if (seconds <= 0) {
            window.clearInterval(interval);
            deadline = 0;
            expired = true;
            timeout();
          }
        };
        interval = window.setInterval(tick, 250);
        tick();
      }
    }
    const practice = settings.parentElement?.hidden || location.hash === "#oefenen";
    settings.querySelector("button")?.remove();
    if (!practice) return start();
    round = new FormatRound("classic", actual);
    const apply = document.createElement("button");
    apply.className = "action";
    apply.type = "button";
    translatedText(apply, () => label("apply"));
    apply.onclick = () => {
      prepareClock();
      dispose();
      const own = turn;
      loading = true;
      panel.append(status, news);
      renderStatus();
      view?.refresh();
      void prepare().then(() => {
        if (turn !== own) return;
        loading = false;
        start();
      });
    };
    settings.append(apply);
    // Optional extra above the practice map, so it starts collapsed there.
    settings.open = false;
    panel.prepend(settings);
  }

  function submit(point: Point) {
    if (deadline && Date.now() >= deadline) tick();
    if (!round || expired) return false;
    if (settings.parentElement === panel) {
      if (settings.open || mode.value !== round.mode || +timer.value || +budget.value) {
        settings.querySelector("button")?.click();
        return false;
      }
      settings.remove();
    }
    if (round.current) {
      if (ready()) answerStage();
      return false;
    }
    const done = round.submit(point);
    if (!done) {
      renderStatus();
      if (round.guesses.length) showTemperature();
    }
    return done;
  }

  function finish(result: Result) {
    const played = round;
    if (!played) return;
    const timedOut = expired;
    dispose();
    rows.push(result);
    const target = spot;
    const region = target?.regionNames;
    const guesses = chosen.slice();
    const report = () => {
      const parts = timedOut ? [label("expired")] : [];
      if (played.mode === "temperature" && played.guesses.length) parts.push(label("temperature") + " · " + played.guesses.map(guess => km(guess)).join(" → "));
      if (played.questions.length) {
        parts.push(label("zoom") + " " + played.correct + "/" + played.questions.length);
        played.questions.forEach(({ level, answer }, i) => {
          const correct = level !== "region" ? name(answer) : regionName(region) ?? t(answer);
          parts.push(label(level === "region" ? regionLabel(countryCode(target!, countries)) : level) + " · "
            + (guesses[i] ? placeName(level, guesses[i]) : "—") + " → " + correct);
        });
      }
      return parts.join(" · ");
    };
    details.push(report);
    const history = rows.slice();
    const reports = details.slice();
    results.classList.toggle("time-up", timedOut);
    const overview = document.createElement("details");
    localize(results, () => {
      results.replaceChildren([report(), balance(history)].filter(Boolean).join(" · "));
      if (!result.last) return;
      const total = totals(history, budgetKm());
      const heading = document.createElement("summary");
      heading.textContent = [label("summary"), history.some(row => !row.missed) ? km(total.km) : "", hintCount(total.hints),
        total.score.toLocaleString(locale) + " " + label("points")].filter(Boolean).join(" · ");
      const list = document.createElement("ol");
      history.forEach((row, i) => {
        const item = document.createElement("li");
        const score = row.missed ? "0 " + label("points") + " · " + hintCount(row.hints)
          : scoreLabel(row.km, row.hints, false, row.steps, row.jumpCost, row.halfScore);
        item.textContent = [t(row.title), row.missed ? label("missed") : km(row.km), score,
          reports[i]()].filter(Boolean).join(" · ");
        list.append(item);
      });
      overview.replaceChildren(heading, list);
      results.append(overview);
    });
    if (result.last) {
      rows.length = details.length = 0;
    }
  }

  function setup(root: HTMLElement) {
    root.append(settings);
    // Ordinary fields on the start form: always open, without a summary to fold them.
    settings.open = true;
    const answer = document.getElementById("answer")!;
    answer.before(panel);
    answer.after(results);
  }

  // The choices that differ from an ordinary game.
  const settingsChosen = () => ({ format: mode.value as Mode, timer: +timer.value || undefined, budget: budgetKm() || undefined });
  const stages = (): [number, number] | undefined => round?.questions.length ? [round.correct, round.questions.length] : undefined;

  // The button names the place it locks in, or says where the pin has to go.
  function action() {
    if (loading || !round?.current) return;
    const { level } = round.current;
    return ready() ? label("confirm", placeName(level, under)) : prompt(level);
  }

  return { setup, scale, prepare, prepareClock, begin, place, ready, action, submit, finish, dispose, chosen: settingsChosen, stages };
}
