import { countdown } from "../countdown.ts";
import { explainChoice } from "../choice-help.ts";
import { continents, worldAreas, type Place } from "../game/locations.ts";
import { worldHalfScore, type Point } from "../game/game.ts";
import { areaName } from "../game/world.ts";
import { locale, localize, regionName, t, translatedText } from "../i18n/i18n.ts";
import { hintCount, scoreLabel } from "../score.ts";
import { label, type Label } from "./labels.ts";
import type { Level } from "../map-choice/choice.ts";
import { budgetFor, countryCode, regionLabel, attempts, FormatRound, totals, zoomQuestions, type Result, type Mode } from "./rules.ts";
import "./style.css";

const countries = new Map(worldAreas.map(area => [area.country, area.continent]));
const km = (distance: number) => distance.toLocaleString(locale, { maximumFractionDigits: 1 }) + " km";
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
  function prepareClock() {
    if (+timer.value) clock.prepare();
  }
  const status = document.createElement("span");
  status.setAttribute("role", "status");
  const zoom = document.createElement("div");
  const rows: Result[] = [];
  const details: (() => string)[] = [];
  let round: FormatRound | undefined;
  let place: Place | undefined;
  let interval: number | undefined;
  let deadline = 0;
  let expired = false;
  let tick = () => {};

  function dispose() {
    window.clearInterval(interval);
    clock.hide();
    deadline = 0;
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
      parts.push(label("attempts") + " " + (round.guesses.length + 1) + "/" + attempts, label(round.feedback));
    }
    if (round?.mode === "zoom" && !round.current) parts.push(label("exact"));
    status.textContent = parts.filter(Boolean).join(" · ");
  }
  localize(status, renderStatus);

  function ask() {
    zoom.replaceChildren();
    renderStatus();
    const question = round?.current;
    if (!question) return;
    const field = document.createElement("label");
    const caption = document.createElement("span");
    // Follow the country the player chose: the right one would give the answer away.
    const stage = round!.questions.findIndex(({ level }) => level === "country");
    const country = stage < 0 ? countryCode(place!, countries) : round!.choices[stage];
    translatedText(caption, () => label(question.level === "region" ? regionLabel(country) : question.level));
    const input = document.createElement(question.level === "region" ? "input" : "select");
    if (input instanceof HTMLSelectElement) {
      const keys = question.level === "country" ? [...countries.keys()] : Object.keys(continents);
      localize(input, () => {
        const previous = input.value;
        input.replaceChildren(new Option("—", ""));
        for (const key of keys.sort((a, b) => name(a).localeCompare(name(b), locale)))
          input.add(new Option(name(key), key));
        input.value = previous;
      });
    } else input.maxLength = 100;
    field.append(caption, input);
    const next = document.createElement("button");
    next.type = "button";
    next.className = "action";
    translatedText(next, () => label("next"));
    next.onclick = () => {
      if (!round?.choose(input.value)) return input.focus();
      ask();
      zoom.querySelector<HTMLElement>("input,select")?.focus();
    };
    zoom.append(field, next);
  }

  function begin(target: Place, actual: Point, timeout: () => void, known: Level = "world") {
    place = target;
    if (!panel.isConnected) setup(document.getElementById("settings")!);
    dispose();
    expired = false;
    results.classList.remove("time-up");
    localize(results, () => results.replaceChildren());
    function start() {
      panel.replaceChildren(status, zoom);
      round = new FormatRound(mode.value as Mode, actual, mode.value === "zoom"
        ? zoomQuestions(target, countries, known) : []);
      ask();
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
      start();
    };
    settings.append(apply);
    // Optional extra above the practice map, so it starts collapsed there.
    settings.open = false;
    panel.prepend(settings);
  }

  function submit(pin: Point) {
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
      zoom.querySelector<HTMLElement>("input,select")?.focus();
      return false;
    }
    const done = round.submit(pin);
    if (!done) renderStatus();
    return done;
  }

  function finish(result: Result) {
    const played = round;
    if (!played) return;
    const timedOut = expired;
    dispose();
    rows.push(result);
    const target = place;
    const region = target?.regionNames;
    const report = () => {
      const parts = timedOut ? [label("expired")] : [];
      if (played.mode === "temperature" && played.guesses.length) parts.push(label("temperature") + " · " + played.guesses.map(km).join(" → "));
      if (played.questions.length) {
        parts.push(label("zoom") + " " + played.correct + "/" + played.questions.length);
        played.questions.forEach(({ level, answer }, i) => {
          const choice = played.choices[i];
          // A typed region stays as the player wrote it.
          const correct = level !== "region" ? name(answer)
            : regionName(region) ?? t(answer);
          parts.push(label(level === "region" ? regionLabel(countryCode(target!, countries)) : level) + " · " + (choice ? level === "region" ? choice : name(choice) : "—") + " → " + correct);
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
  const chosen = () => ({ format: mode.value as Mode, timer: +timer.value || undefined, budget: budgetKm() || undefined });
  const stages = (): [number, number] | undefined => round?.questions.length ? [round.correct, round.questions.length] : undefined;

  return { setup, scale, prepareClock, begin, submit, finish, dispose, chosen, stages };
}
