import { points, type Difficulty, type Point } from "../game/game.ts";
import { totals, type Mode } from "../formats/rules.ts";

// Every atlas round carries the game it belongs to. The scoreboard only groups
// those rounds, so a score and its places cannot drift apart.
export const kinds = ["solo", "daily", "shared", "streak", "group"] as const;
export const groupStyles = ["versus", "coop", "bullseye", "teams"] as const;
const levels = ["mixed", "easy", "hard"] as const satisfies readonly Difficulty[];
const movements = ["walk", "turn", "still"] as const;
const formats = ["classic", "temperature", "zoom"] as const satisfies readonly Mode[];

export type GameInfo = {
  id: string;
  kind: typeof kinds[number];
  // Counts from one. A streak has no planned number of rounds.
  round: number;
  rounds?: number;
  // The map choice, with its name at the time: a saved area can be renamed or removed.
  map?: string;
  mapName?: string;
  level?: Difficulty;
  movement?: typeof movements[number];
  format?: Mode;
  timer?: number;
  budget?: number;
  // The miss in kilometres that earned half the points on this map. Games without it use the World scale.
  halfScore?: number;
  style?: typeof groupStyles[number];
  // Seconds per player when a group takes turns exploring.
  relay?: number;
};
// What stays the same from round to round.
export type GameSettings = Omit<GameInfo, "round">;

export function validGame(value: unknown): value is GameInfo {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const game = value as Record<string, unknown>;
  const text = (item: unknown) => typeof item === "string" && !!item;
  const count = (item: unknown) => Number.isSafeInteger(item) && Number(item) > 0;
  const positive = (item: unknown) => Number.isFinite(item) && Number(item) > 0;
  const one = (list: readonly string[]) => (item: unknown) => list.some(option => option === item);
  const optional: Record<string, (item: unknown) => boolean> = {
    rounds: count, map: text, mapName: text, level: one(levels), movement: one(movements),
    format: one(formats), timer: count, budget: count, halfScore: positive, style: one(groupStyles), relay: count,
  };
  return text(game.id) && one(kinds)(game.kind) && count(game.round)
    && Object.entries(game).every(([key, item]) => ["id", "kind", "round"].includes(key)
      || Object.hasOwn(optional, key) && (item === undefined || optional[key](item)));
}

// What a round adds for the scoreboard. Shared by reading, importing and validating.
export type RoundDetails = {
  game?: GameInfo;
  pano?: string;
  clue?: string;
  province?: string;
  // The catalogue name followed by one name per language.
  regionNames?: string[];
  // Right answers and questions in the zoom format.
  stages?: [correct: number, asked: number];
  // Streak rounds are right or wrong and have no distance.
  correct?: boolean;
  answer?: string;
};
const isText = (item: unknown) => typeof item === "string";
export const details: Record<keyof RoundDetails, (item: unknown) => boolean> = {
  game: validGame,
  pano: isText,
  clue: isText,
  province: isText,
  regionNames: item => Array.isArray(item) && item.every(isText),
  stages: item => Array.isArray(item) && item.length === 2 && item.every(n => Number.isSafeInteger(n) && n >= 0) && item[0] <= item[1],
  correct: item => typeof item === "boolean",
  answer: item => isText(item) && /^[A-Z]{2}$/.test(String(item)),
};

export type PlayedRound = RoundDetails & {
  played: string;
  individual?: boolean;
  // Rounds from before the scoreboard name a place only if they used Street View.
  world?: unknown;
  km?: number;
  hints?: number;
  steps?: number;
  jumpCost?: number;
};
export type Game<T> = {
  id: string;
  // Rounds from before the scoreboard stand alone, without settings.
  kind: GameInfo["kind"] | "earlier";
  info?: GameInfo;
  rounds: T[];
  played: string;
  finished: boolean;
  score: number;
  // The best possible score. A streak has none.
  max?: number;
};

export const missed = (round: PlayedRound) => !!round.game && round.km === undefined && round.correct === undefined;
export const roundPoints = (round: PlayedRound) =>
  round.km === undefined ? 0 : points(round.km, round.steps, round.jumpCost, round.game?.halfScore);

export function groupGames<T extends PlayedRound>(rounds: T[]): Game<T>[] {
  const groups = new Map<string, T[]>();
  rounds.forEach((round, i) => {
    // Practice rounds have neither a game nor a Street View scene.
    if (!round.game && (round.km === undefined || !round.individual && !round.world)) return;
    const id = round.game ? "game:" + round.game.id : "round:" + i;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(round);
  });
  return [...groups].map(([id, list]) => {
    list.sort((a, b) => (a.game?.round ?? 0) - (b.game?.round ?? 0) || a.played.localeCompare(b.played));
    const info = list[0].game;
    const kind = info?.kind ?? "earlier";
    const streak = kind === "streak";
    // Rounds left unplayed count as zero, so an abandoned game does not lead the board.
    const planned = Math.max(info?.rounds ?? 1, list.length);
    return {
      id, kind, info, rounds: list, played: list[0].played,
      // A group player can miss a round, so count them.
      finished: streak ? list.some(round => round.correct === false) : list.length >= planned,
      score: streak ? list.filter(round => round.correct).length : list.reduce((sum, round) => sum + roundPoints(round), 0),
      max: streak ? undefined : planned * points(0),
    };
  });
}

export type Order = "newest" | "best";
export function sortGames<T>(games: Game<T>[], order: Order) {
  const newest = (a: Game<T>, b: Game<T>) => Date.parse(b.played) - Date.parse(a.played);
  // Compare by share of the maximum, so one round and five rounds can stand side by side.
  const share = (game: Game<T>) => game.max ? game.score / game.max : -1;
  return games.toSorted(order === "newest" ? newest
    : (a, b) => share(b) - share(a) || b.score - a.score || newest(a, b));
}

// Undefined while the game has no budget or was never finished.
export function budgetLeft(game: Game<PlayedRound>) {
  const budget = game.info?.budget;
  if (!budget || !game.finished) return;
  return totals(game.rounds.map(round => ({ title: "", km: round.km ?? 0, hints: 0, steps: 0, last: false, missed: missed(round) })), budget).remaining;
}

// Opens Google Maps without a key. The coordinates serve when the panorama has been replaced.
export function streetViewLink(actual: Point, pano?: string) {
  const query = new URLSearchParams({ api: "1", map_action: "pano", viewpoint: actual.lat + "," + actual.lng, heading: "0", pitch: "0" });
  if (pano) query.set("pano", pano);
  return "https://www.google.com/maps/@?" + query;
}
