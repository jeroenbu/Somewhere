import { areaName } from "../game/world.ts";
import { localize } from "../i18n/i18n.ts";
import { weakest, type Round } from "./analysis.ts";
import { countryPath, countryShapes, projection, silhouette } from "./countries.ts";
import { clearQuiz, playableCountries, readQuiz, recordQuiz } from "./history.ts";
import { makeQuestion, quizPool, quizWeights, type Question } from "./quiz.ts";
import { lt, number } from "./text.ts";
import { clueBlock, dimensionLabel, dimensionValue, h, s } from "./view.ts";

// A viewBox around the country with room for its neighbours, so small countries are still findable.
function frame(code: string) {
  const shape = countryShapes().find(item => item.code === code)!;
  const [[west, south], [east, north]] = shape.bounds;
  if (west > east) return "0 0 720 360";
  const [x0, y1] = projection([west, south])!;
  const [x1, y0] = projection([east, north])!;
  const width = Math.min(720, Math.max((x1 - x0) * 2.5, (y1 - y0) * 5, 18));
  const height = width / 2;
  const x = Math.min(720 - width, Math.max(0, (x0 + x1) / 2 - width / 2));
  const y = Math.min(360 - height, Math.max(0, (y0 + y1) / 2 - height / 2));
  return [x, y, width, height].map(n => n.toFixed(1)).join(" ");
}

function figure(question: Question) {
  if (question.kind === "clues") {
    // Language names, scripts and regional notes can give the answer away.
    const list = h("dl");
    for (const key of ["letters", "side", "sun"] as const) {
      const value = dimensionValue(question.country, key);
      if (value) list.append(h("dt", {}, dimensionLabel(key)), h("dd", {}, value));
    }
    return h("div", { class: "learn-clues quiz-clues" }, list);
  }
  if (question.kind === "shape") {
    const svg = s("svg", { viewBox: "0 0 300 220", class: "quiz-shape", role: "img", "aria-label": lt("Omtrek van een land") });
    svg.append(s("path", { d: silhouette(question.country)!, class: "quiz-target" }));
    return svg;
  }
  const svg = s("svg", { viewBox: frame(question.country), class: "quiz-place", role: "img", "aria-label": lt("Kaart met één gemarkeerd land") });
  for (const shape of countryShapes()) {
    svg.append(s("path", { d: countryPath(shape.code)!, class: shape.code === question.country ? "quiz-target" : "quiz-other" }));
  }
  return svg;
}

export function quizPanel(host: HTMLElement, rounds: Round[]) {
  const pool = quizPool(playableCountries());
  const weak = weakest(rounds);
  let question: Question | undefined;
  let answer: string | undefined;
  let asked = 0, right = 0;
  let saved = true;

  function ask(focus = false) {
    const options = { weights: quizWeights(pool, weak, readQuiz()), previous: question?.country };
    const clues = asked % 3 === 1 ? makeQuestion(pool, { ...options, kind: "clues" }) : undefined;
    question = clues ?? makeQuestion(pool, options);
    answer = undefined;
    build();
    if (focus) (host.querySelector(".quiz-options button") as HTMLElement | null)?.focus({ preventScroll: true });
  }

  function choose(code: string) {
    if (!question || answer) return;
    answer = code;
    asked++;
    const correct = code === question.country;
    if (correct) right++;
    saved = recordQuiz(question.country, correct);
    build(true);
    (host.querySelector(".quiz-next") as HTMLElement | null)?.focus({ preventScroll: true });
  }

  function build(keepFigure = false) {
    const previous = keepFigure ? host.querySelector("figure > :first-child") : null;
    host.replaceChildren();
    const intro = h("p", { class: "learn-intro" }, lt("Herken landen aan hun vorm, ligging of aanwijzingen op straat. Landen die je vaker mist, komen vaker terug. Je resultaten blijven op dit apparaat."));
    if (!question) {
      if (pool.length < 2) {
        host.append(h("section", { class: "learn-quiz" }, intro, h("p", { class: "learn-muted" }, lt("De quiz kan niet starten zonder landenkaart."))));
        return;
      }
      return ask();
    }
    const current = question;
    const done = answer !== undefined;
    const options = h("div", { class: "quiz-options", role: "group", "aria-label": lt("Antwoorden") });
    for (const code of current.options) {
      const mark = done && code === current.country ? "✓ " : done && code === answer ? "✗ " : "";
      const button = h("button", { type: "button", disabled: done,
        class: done && code === current.country ? "correct" : done && code === answer ? "wrong" : "" }, mark + areaName(code));
      button.onclick = () => choose(code);
      options.append(button);
    }
    const feedback = h("div", { class: "quiz-feedback", role: "status", "aria-live": "polite" });
    if (done) {
      feedback.append(h("p", {}, answer === current.country
        ? lt("Goed! Dat is {country}.", { country: areaName(current.country) })
        : lt("Het was {country}, niet {guess}.", { country: areaName(current.country), guess: areaName(answer!) })));
      if (!saved) feedback.append(h("p", { class: "learn-muted" }, lt("Resultaat niet bewaard. Controleer je browseropslag.")));
      feedback.append(h("details", {}, h("summary", {}, lt("Waar herken je {country}?", { country: areaName(current.country) })), clueBlock(current.country)));
    }
    const next = h("button", { type: "button", class: "quiz-next" }, lt("Volgende vraag"));
    next.hidden = !done;
    next.onclick = () => ask(true);
    const reset = h("button", { type: "button", class: "learn-danger" }, lt("Wis quizresultaten"));
    reset.disabled = !Object.keys(readQuiz()).length;
    reset.onclick = () => {
      if (!confirm(lt("Alle quizresultaten op dit apparaat wissen? Je rondes en notities blijven bewaard."))) return;
      clearQuiz();
      build();
    };
    host.append(h("section", { class: "learn-quiz" }, intro,
      h("p", { class: "quiz-score", role: "status" }, asked ? lt("Deze sessie: {right} van {asked} goed", { right: number(right), asked: number(asked) }) : lt("Welk land is dit?")),
      h("figure", {}, previous ?? figure(current), h("figcaption", {}, current.kind === "clues" ? lt("Bij welk land passen deze aanwijzingen?")
        : current.kind === "shape" ? lt("Welk land heeft deze omtrek?") : lt("Welk land is gemarkeerd?"))),
      options, feedback, h("div", { class: "learn-actions" }, next, reset)));
  }

  localize(host, () => build());
}
