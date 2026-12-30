import { compass, points, type Point } from "./game/game.ts";
import { directions } from "./game/world.ts";
import { distanceText, locale, localize, t, translatedText } from "./i18n/i18n.ts";
import { hintCount, stepLabel, verdict } from "./score.ts";
import "./recap.css";

// A card over Street View that celebrates the round just played. The live
// region under the map keeps announcing the same result to screen readers.
export type RecapRound = {
  title: () => string;
  actual: Point;
  // Both are missing when time ran out without a guess.
  pin?: Point;
  km?: number;
  hints: number;
  steps: number;
  jumpCost: number;
  halfScore?: number;
};

const best = points(0);
const score = (round: RecapRound) => round.km === undefined ? 0 : points(round.km, round.steps, round.jumpCost, round.halfScore);
const number = (value: number, digits = 0) => value.toLocaleString(locale, { maximumFractionDigits: digits });
const distance = (km: number) => distanceText(km, km < 100 ? 1 : 0);

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text?: () => string) {
  const node = document.createElement(tag);
  node.className = className;
  if (text) translatedText(node, text);
  return node;
}

// Counts up once. A change of language shows the final value.
function counter(value: number, show: (value: number) => string) {
  const node = make("b");
  let frame = 0;
  localize(node, () => {
    cancelAnimationFrame(frame);
    node.textContent = show(value);
  });
  if (value && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const began = performance.now();
    const step = (now: number) => {
      const part = Math.min(1, Math.max(0, now - began) / 1100);
      node.textContent = show(value * (1 - (1 - part) ** 4));
      if (part < 1) frame = requestAnimationFrame(step);
    };
    step(began);
  }
  return node;
}

function figure(value: number, show: (value: number) => string, caption: () => string) {
  const box = make("span", "recap-figure");
  box.append(counter(value, show), make("small", "", caption));
  return box;
}

const whole = (value: number) => number(Math.round(value));
let close: (() => void) | undefined;
export function hideRecap() {
  close?.();
}

function open(heading: () => string, eyebrow: () => string, cheer: boolean, content: Node[]) {
  hideRecap();
  const game = document.getElementById("game")!, panel = document.getElementById("panel")!;
  const root = make("div", "recap"), card = make("section", "recap-card");
  localize(card, () => card.setAttribute("aria-label", t("Samenvatting van je ronde")));
  const dismiss = make("button", "recap-close");
  dismiss.type = "button";
  dismiss.textContent = "×";
  localize(dismiss, () => dismiss.setAttribute("aria-label", t("Sluiten")));
  const leave = () => {
    hideRecap();
    document.getElementById("guess")!.focus({ preventScroll: true });
  };
  dismiss.onclick = leave;
  card.append(dismiss, make("p", "recap-eyebrow", eyebrow), make("h2", "", heading), ...content);
  root.append(card);
  if (cheer) {
    const sparks = make("div", "recap-sparks");
    sparks.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 18; i++) {
      const spark = make("i");
      spark.style.setProperty("--turn", i * 20 + "deg");
      spark.style.setProperty("--far", 150 + i * 53 % 130 + "px");
      sparks.append(spark);
    }
    root.prepend(sparks);
  }
  // The map and its button stay free: use the space beside the panel, or else above it.
  const fit = () => {
    const area = game.getBoundingClientRect(), box = panel.getBoundingClientRect();
    const beside = area.right - box.right >= 260;
    root.classList.toggle("beside", beside);
    root.style.left = beside ? box.right - area.left + "px" : "0";
    root.style.height = beside ? "100%" : Math.max(0, box.top - area.top) + "px";
  };
  const resize = new ResizeObserver(fit);
  resize.observe(panel);
  resize.observe(game);
  // Escape closes the card first and leaves an enlarged map alone.
  const escape = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    if (card.contains(document.activeElement)) leave();
    else hideRecap();
  };
  document.addEventListener("keydown", escape, true);
  close = () => {
    close = undefined;
    resize.disconnect();
    document.removeEventListener("keydown", escape, true);
    root.remove();
  };
  fit();
  panel.before(root);
}

// One bar per planned round, filled by its share of the maximum.
function bars(scores: number[], planned: number) {
  const strip = make("div", "recap-bars");
  strip.setAttribute("aria-hidden", "true");
  for (let i = 0; i < planned; i++) {
    const bar = make("i");
    if (i < scores.length) bar.style.setProperty("--share", String(scores[i] / best));
    if (i === scores.length - 1) bar.className = "now";
    strip.append(bar);
  }
  return strip;
}

export function showRecap(rounds: RecapRound[], planned: number, eyebrow: () => string, select: (round?: number) => void = () => {}) {
  const round = rounds.at(-1)!;
  const { km, pin, actual } = round;
  const scores = rounds.map(score);
  const total = scores.reduce((sum, value) => sum + value, 0);
  const place = make("p", "recap-place", round.title);
  const figures = make("div", "recap-figures");
  figures.append(figure(scores.at(-1)!, whole, () => t("van {max} punten", { max: number(best) })));
  if (km !== undefined) figures.append(figure(km, value => distanceText(value, km < 100 ? 1 : 0, km), () =>
    [t("ernaast"), pin && km >= 1 && directions[compass(actual, pin)]()].filter(Boolean).join(" · ")));
  const costs = make("p", "recap-costs", () => [round.hints && hintCount(round.hints),
    (round.steps || round.jumpCost) && stepLabel(round.steps, round.jumpCost)].filter(Boolean).join(" · "));
  const cheer = km === undefined ? "Tijd voorbij" : verdict(scores.at(-1)!);
  const content: Node[] = [place, figures, costs];
  if (planned > 1) {
    const sum = make("p", "recap-total");
    sum.append(make("span", "", () => t(rounds.length === planned ? "Eindscore" : "Tussenstand")), counter(total, whole),
      make("small", "", () => t("van {max} punten", { max: number((rounds.length === planned ? planned : rounds.length) * best) })));
    content.push(bars(scores, planned), sum);
    if (rounds.length === planned) {
      sum.classList.add("final");
      // Each row shows its round on the map, the first one all of them.
      const list = make("ul", "recap-rounds");
      const row = (round: number | undefined, ...parts: Node[]) => {
        const item = make("li"), button = make("button");
        button.type = "button";
        button.setAttribute("aria-pressed", String(round === undefined));
        button.append(...parts);
        button.onclick = () => {
          for (const other of list.querySelectorAll("button")) other.setAttribute("aria-pressed", String(other === button));
          select(round);
        };
        item.append(button);
        list.append(item);
      };
      row(undefined, make("span", "", () => t("Alle rondes op de kaart")));
      rounds.forEach(({ title, km }, i) => row(i, make("span", "", () => i + 1 + ". " + title()),
        make("small", "", () => km === undefined ? t("Tijd voorbij") : distance(km)), make("b", "", () => number(scores[i]))));
      content.push(list, make("p", "recap-legend", () => t("Speld: de juiste plek. Rondje: jouw gok.")));
    }
  }
  open(() => t(cheer), eyebrow, ["Voltreffer!", "Heel dichtbij!"].includes(cheer), content);
}

export function showStreakRecap(title: () => string, correct: boolean, length: number, answer: () => string) {
  const figures = make("div", "recap-figures");
  figures.append(figure(length, whole, () => t(length === 1 ? "land geraden" : "landen geraden")));
  open(() => t(correct ? "Goed geraden" : "Reeks voorbij"), () => t("Landenreeks"), correct,
    [make("p", "recap-place", title), figures, make("p", "recap-costs", () => correct ? "" : t("Jouw gok") + ": " + answer())]);
}
