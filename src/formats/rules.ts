import { distance, points, validAnswer, worldHalfScore, type Point } from "../game/game.ts";
import type { Place } from "../game/locations.ts";
import { inEveryLanguage } from "../i18n/i18n.ts";
import { normalize } from "../lists.ts";
import { levels, type Level as Known } from "../map-choice/choice.ts";

export type Mode = "classic" | "temperature" | "zoom";
export const attempts = 4;
export type Stage = Exclude<Known, "world">;
// The outlines and the game sometimes name a region differently, so every known name counts.
export type Question = { level: Stage; answer: string; names?: string[] };
export type Result = { title: string; km: number; hints: number; steps: number; jumpCost?: number; halfScore?: number; last: boolean; missed?: boolean };

export function countryCode(place: Place, countries: Map<string, string>) {
  const names = new Intl.DisplayNames("nl", { type: "region" });
  return [...countries.keys()].find(code => code === place.country || names.of(code) === place.country);
}

// Ask from the widest stage down, without those the chosen map already gives away.
export function zoomQuestions(place: Place, countries: Map<string, string>, known: Known = "world"): Question[] {
  const country = countryCode(place, countries);
  const questions: Question[] = [];
  if (country) {
    questions.push({ level: "continent", answer: countries.get(country)! }, { level: "country", answer: country });
  }
  if (place.province) questions.push({ level: "region", answer: place.province,
    names: [place.province, ...place.regionNames ?? inEveryLanguage(place.province)] });
  return questions.filter(question => levels.indexOf(question.level) > levels.indexOf(known));
}

// Some countries have a wider region above the one that counts, such as Toscana above Siena.
export const regionLabel = (country?: string) => country === "FR" ? "department"
  : ["BE", "IT", "NL"].includes(country!) ? "province" : "region";

// "Cork (city)" is also answered by "Cork".
const spellings = (name: string) => [normalize(name), normalize(name.replace(/\(.*\)/, ""))];
export function rightAnswer({ answer, names }: Question, choice: string) {
  return names ? names.flatMap(spellings).includes(normalize(choice)) : choice === answer;
}

export class FormatRound {
  mode: Mode;
  start: Point;
  questions: Question[];
  choices: string[] = [];
  guesses: number[] = [];
  feedback: "first" | "warmer" | "colder" | "equal" = "first";
  complete = false;

  constructor(mode: Mode, start: Point, questions: Question[] = []) {
    this.mode = mode;
    this.start = { ...start };
    this.questions = mode === "zoom" ? questions : [];
  }

  get current() { return this.questions[this.choices.length]; }

  choose(value: string) {
    if (!this.current || !value.trim() || this.complete) return false;
    this.choices.push(value.trim());
    return true;
  }

  get correct() {
    return this.choices.filter((choice, i) => rightAnswer(this.questions[i], choice)).length;
  }

  submit(pin: Point) {
    if (this.complete || this.current || !validAnswer({ pin })) return false;
    const km = distance(pin, this.start);
    const previous = this.guesses.at(-1);
    this.guesses.push(km);
    if (previous !== undefined) this.feedback = km < previous ? "warmer" : km > previous ? "colder" : "equal";
    this.complete = this.mode !== "temperature" || this.guesses.length >= attempts || km === 0;
    return this.complete;
  }
}

// How warm a guess is, in words. It follows the points, so it suits the size of the map.
export type Heat = "blazing" | "hot" | "warm" | "lukewarm" | "cold" | "freezing";
export function heat(km: number, halfScore: number): Heat {
  const score = points(km, 0, 0, halfScore);
  return score >= 900 ? "blazing" : score >= 700 ? "hot" : score >= 500 ? "warm"
    : score >= 250 ? "lukewarm" : score >= 100 ? "cold" : "freezing";
}

// Budgets are named after their distance on the World map. Smaller maps get the same
// share of their own scale, rounded to a distance that reads easily.
export function budgetFor(worldKm: number, halfScore: number) {
  const km = worldKm * halfScore / worldHalfScore;
  const step = Math.max(1, 10 ** Math.floor(Math.log10(km)) / 2);
  return Math.max(1, Math.round(km / step) * step);
}

export function totals(results: Result[], budget: number) {
  const answered = results.filter(row => !row.missed);
  const km = answered.reduce((sum, row) => sum + row.km, 0);
  return {
    km, remaining: answered.length < results.length ? null : budget - km,
    score: answered.reduce((sum, row) => sum + points(row.km, row.steps, row.jumpCost, row.halfScore), 0),
    hints: results.reduce((sum, row) => sum + row.hints, 0),
  };
}
