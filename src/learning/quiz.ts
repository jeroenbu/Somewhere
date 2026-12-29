import { geoCentroid } from "d3-geo";
import { distance, draw } from "../game/game.ts";
import { countryShapes } from "./countries.ts";
import { facts } from "./clues.ts";
import type { CountryStats } from "./analysis.ts";
import type { QuizStats } from "./history.ts";

export type Kind = "shape" | "place" | "clues";
export type Question = { kind: Kind; country: string; options: string[] };

const centroids = new Map<string, { lat: number; lng: number }>();
let source: ReturnType<typeof countryShapes> | undefined;
function centre(code: string) {
  const shapes = countryShapes();
  if (source !== shapes) {
    source = shapes;
    centroids.clear();
    for (const shape of shapes) {
      const [lng, lat] = geoCentroid(shape.feature);
      centroids.set(shape.code, { lat, lng });
    }
  }
  return centroids.get(code);
}

// Countries the quiz can draw: playable ones with a polygon on the map.
export function quizPool(playable: string[]) {
  const drawn = new Set(countryShapes().map(shape => shape.code));
  return playable.filter(code => drawn.has(code));
}

// Weak spots come up more often: countries missed in rounds, and countries missed in earlier quizzes.
export function quizWeights(pool: string[], weak: CountryStats[], quiz: QuizStats) {
  const weights = new Map<string, number>();
  const rank = new Map(weak.map((stats, index) => [stats.country, index]));
  for (const code of pool) {
    let weight = 1;
    const index = rank.get(code);
    if (index !== undefined) weight += 2 * (1 - index / Math.max(1, weak.length));
    const row = quiz[code];
    if (row && row.asked > 0) weight += 3 * (1 - row.correct / row.asked);
    weights.set(code, weight);
  }
  return weights;
}

function pickWeighted(pool: string[], weights: Map<string, number>, random: () => number) {
  const total = pool.reduce((sum, code) => sum + (weights.get(code) ?? 1), 0);
  let roll = random() * total;
  for (const code of pool) {
    roll -= weights.get(code) ?? 1;
    if (roll < 0) return code;
  }
  return pool.at(-1)!;
}

// Keep countries with the same language or a matching set of letters out of the alternatives.
function distinctClues(answer: string, other: string) {
  const a = facts[answer], b = facts[other];
  if (!a?.letters || !b) return false;
  if (a.side !== b.side || (a.sun && b.sun && a.sun !== b.sun)) return true;
  const letters = b.letters;
  return !!letters && !a.languages.some(language => b.languages.includes(language))
    && a.letters.split(" ").some(letter => !letters.includes(letter));
}

// Wrong answers are neighbours on the map, since those are the ones worth telling apart.
export function makeQuestion(pool: string[], options: {
  weights?: Map<string, number>; random?: () => number; previous?: string; kind?: Kind; choices?: number;
} = {}): Question | undefined {
  const random = options.random ?? Math.random;
  if (pool.length < 2) return undefined;
  const count = Math.min(pool.length, options.choices ?? 4);
  const candidates = pool.filter(code => code !== options.previous && (options.kind !== "clues" || facts[code]?.letters));
  if (!candidates.length) return undefined;
  const country = pickWeighted(candidates, options.weights ?? new Map(), random);
  const from = centre(country);
  const near = pool.filter(code => code !== country && (options.kind !== "clues" || distinctClues(country, code)))
    .map(code => ({ code, km: from && centre(code) ? distance(from, centre(code)!) : Infinity }))
    .sort((a, b) => a.km - b.km || a.code.localeCompare(b.code))
    .slice(0, 8).map(item => item.code);
  if (near.length < count - 1 && options.kind === "clues") return undefined;
  const wrong = draw(near, Math.min(near.length, count - 1), random);
  return {
    kind: options.kind ?? (random() < 0.5 ? "shape" : "place"),
    country,
    options: draw([country, ...wrong], wrong.length + 1, random),
  };
}
