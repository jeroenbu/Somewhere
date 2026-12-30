import { points, type Point } from "../game/game.ts";

// One saved Street View round, reduced to what the learning views need.
export type Round = {
  id: string;
  played: number;
  title: string;
  // The place as saved for World rounds. Other rounds only have a title.
  place?: string;
  // Country of the starting point (ISO 3166-1 alpha-2), taken from the catalogue or from the coordinates.
  country?: string;
  // Country that contains the player's pin. Undefined at sea or without a pin.
  guessed?: string;
  actual?: Point;
  guess?: Point;
  km?: number;
  hints: number;
  // Steps walked in Street View. Each one costs a point, as in the score shown after the round.
  steps: number;
  jumpCost?: number;
  // The scale of the map it was played on, see GameInfo.
  halfScore?: number;
  note: string;
  favorite: boolean;
  wishlist: boolean;
};

// Below this many rounds a country average says little.
export const enoughRounds = 3;
// A pin this close to the start that lands in another country says more about a border than about confusion.
export const confusionDistance = 150;
export const confusionMinimum = 2;
// Pulls a single lucky or unlucky round towards a neutral 500-point score when ranking.
const priorPoints = 500;
const priorWeight = 1;

export type CountryStats = {
  country: string;
  rounds: number;
  avgKm: number;
  avgPoints: number;
  avgHints: number;
  // Share of rounds with a pin that landed in the right country, from 0 to 1.
  hitRate: number;
  last: number;
  // Ranking score: average points, shrunk towards a neutral value for countries with few rounds.
  weakness: number;
  enough: boolean;
};

const scored = (round: Round) => round.country !== undefined && round.km !== undefined && round.km >= 0;

export function countryStats(rounds: Round[]): CountryStats[] {
  const groups = new Map<string, Round[]>();
  for (const round of rounds) {
    if (!scored(round)) continue;
    const list = groups.get(round.country!);
    if (list) list.push(round); else groups.set(round.country!, [round]);
  }
  return [...groups].map(([country, list]) => {
    const total = (pick: (round: Round) => number) => list.reduce((sum, round) => sum + pick(round), 0);
    // Compare countries on the one World scale, whatever map each round was played on.
    const sumPoints = total(round => points(round.km!, round.steps, round.jumpCost));
    const withPin = list.filter(round => round.guess !== undefined);
    return {
      country,
      rounds: list.length,
      avgKm: total(round => round.km!) / list.length,
      avgPoints: sumPoints / list.length,
      avgHints: total(round => round.hints) / list.length,
      hitRate: withPin.length ? withPin.filter(round => round.guessed === country).length / withPin.length : 0,
      last: Math.max(...list.map(round => round.played)),
      weakness: (sumPoints + priorPoints * priorWeight) / (list.length + priorWeight),
      enough: list.length >= enoughRounds,
    };
  });
}

// Weakest first. Ties favour the country played longest ago.
export function weakest(rounds: Round[]): CountryStats[] {
  return countryStats(rounds).sort((a, b) => a.weakness - b.weakness || a.last - b.last || a.country.localeCompare(b.country));
}

export type Confusion = {
  // Alphabetical, so a pair has one identity whichever way round it happened.
  a: string;
  b: string;
  // Times the start was in `a` while the pin landed in `b`, and the other way round.
  aAsB: number;
  bAsA: number;
  total: number;
  last: number;
};

export function confusions(rounds: Round[], minimum = confusionMinimum): Confusion[] {
  const pairs = new Map<string, Confusion>();
  for (const round of rounds) {
    const { country, guessed } = round;
    if (!scored(round) || !guessed || guessed === country || round.km! < confusionDistance) continue;
    const [a, b] = [country!, guessed].sort();
    const key = a + b;
    const pair = pairs.get(key) ?? { a, b, aAsB: 0, bAsA: 0, total: 0, last: 0 };
    if (country === a) pair.aAsB++; else pair.bAsA++;
    pair.total++;
    pair.last = Math.max(pair.last, round.played);
    pairs.set(key, pair);
  }
  return [...pairs.values()].filter(pair => pair.total >= minimum)
    .sort((x, y) => y.total - x.total || y.last - x.last || (x.a + x.b).localeCompare(y.a + y.b));
}

export const involving = (list: Confusion[], country: string) => list.filter(pair => pair.a === country || pair.b === country);
export const otherSide = (pair: Confusion, country: string) => pair.a === country ? pair.b : pair.a;

export type PlaceRecord = {
  key: string;
  // Rounds at this place, newest first.
  rounds: Round[];
  title: string;
  place?: string;
  country?: string;
  first: number;
  last: number;
  bestKm?: number;
  latestKm?: number;
  // Score of the latest visit with a distance, steps included.
  latestPoints?: number;
  // Positive when the latest visit was closer than the first visit with a distance.
  improvement?: number;
  observations: string[];
  wishlist: boolean;
};

export function placeKey(round: Pick<Round, "title" | "place" | "country">, world = round.place !== undefined) {
  return world ? "W:" + round.country + ":" + round.place : "T:" + round.title;
}

export function groupPlaces(rounds: Round[]): PlaceRecord[] {
  const groups = new Map<string, Round[]>();
  for (const round of rounds) {
    const key = placeKey(round);
    const list = groups.get(key);
    if (list) list.push(round); else groups.set(key, [round]);
  }
  return [...groups].map(([key, list]) => {
    const newest = [...list].sort((a, b) => b.played - a.played);
    const measured = newest.filter(round => round.km !== undefined);
    const oldest = measured.at(-1);
    return {
      key,
      rounds: newest,
      title: newest[0].title,
      place: newest[0].place,
      country: newest[0].country,
      first: newest.at(-1)!.played,
      last: newest[0].played,
      bestKm: measured.length ? Math.min(...measured.map(round => round.km!)) : undefined,
      latestKm: measured[0]?.km,
      latestPoints: measured[0] && points(measured[0].km!, measured[0].steps, measured[0].jumpCost, measured[0].halfScore),
      improvement: measured.length > 1 ? oldest!.km! - measured[0].km! : undefined,
      observations: [...new Set(newest.map(round => round.note.trim()).filter(Boolean))],
      wishlist: newest.some(round => round.wishlist),
    };
  }).sort((a, b) => b.last - a.last);
}

// "Missed" means the latest visit scored under 400 of 1,000 points: some 375 km or more away on the World map.
export const missedBelow = 400;
export function missedLastTime(record: PlaceRecord) {
  return record.latestPoints !== undefined && record.latestPoints < missedBelow;
}

// Countries to practise first: weakest first, limited to countries the game can actually draw.
export function practiceOrder(rounds: Round[], playable: Iterable<string>): string[] {
  const allowed = new Set(playable);
  return weakest(rounds).map(stats => stats.country).filter(code => allowed.has(code));
}
