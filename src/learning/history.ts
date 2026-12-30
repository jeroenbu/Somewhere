import { atlasPrefix, journalKey, journalLimit, quizKey } from "../settings/keys.ts";
import { worldAreas } from "../game/locations.ts";
import type { Round } from "./analysis.ts";
import { countryAt, validPoint } from "./countries.ts";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

const catalogue = new Set(worldAreas.map(area => area.country));
// Countries that can appear in a round, so a quiz or practice request always has places to draw from.
export const playableCountries = () => [...catalogue];

function store(): Store | undefined {
  try { return localStorage; } catch { return undefined; }
}

function keysOf(storage: Store, prefix: string) {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith(prefix)) keys.push(key);
  }
  return keys;
}

// Reads saved atlas rounds. Unreadable rows are skipped, and a missing or blocked store gives an empty list.
// Only individual Street View rounds count: the illustrated practice round says nothing about a country.
export function loadRounds(storage: Store | undefined = store()): Round[] {
  if (!storage) return [];
  const rounds: Round[] = [];
  try {
    for (const key of keysOf(storage, atlasPrefix)) {
      try {
        const row = JSON.parse(storage.getItem(key)!);
        const played = Date.parse(row?.played);
        if (typeof row?.title !== "string" || !Number.isFinite(played) || row.individual !== true) continue;
        // Newer rounds keep a point near the start instead of the exact one.
        const start = row.actual ?? row.near;
        const actual = validPoint(start) ? { lat: start.lat, lng: start.lng } : undefined;
        const guess = validPoint(row.guess) ? { lat: row.guess.lat, lng: row.guess.lng } : undefined;
        const world = row.world && typeof row.world.place === "string" && /^[A-Z]{2}$/.test(row.world.country)
          ? row.world as { place: string; country: string } : undefined;
        rounds.push({
          id: key, played, title: row.title, place: world?.place,
          country: world?.country ?? (actual && countryAt(actual)),
          guessed: guess && countryAt(guess),
          actual, guess,
          km: Number.isFinite(row.km) && row.km >= 0 ? row.km : undefined,
          hints: Number.isSafeInteger(row.hints) && row.hints >= 0 ? row.hints : 0,
          jumpCost: Number.isSafeInteger(row.jumpCost) && row.jumpCost >= 0 ? row.jumpCost : 0,
          halfScore: Number.isFinite(row.game?.halfScore) && row.game.halfScore > 0 ? row.game.halfScore : undefined,
          steps: Number.isSafeInteger(row.steps) && row.steps >= 0 ? row.steps : 0,
          note: typeof row.note === "string" ? row.note : "",
          favorite: row.favorite === true,
          wishlist: row.wishlist === true,
        });
      } catch { /* Skip malformed rounds. */ }
    }
  } catch { /* Storage is optional. */ }
  return rounds;
}

export { journalKey, journalLimit, quizKey };

// Personal notes per place. They live next to the atlas but outlive its rounds.
export type JournalNote = { text: string; revisit: boolean; title: string; place?: string; country?: string; updated: number };
export type Journal = Record<string, JournalNote>;

function readObject(storage: Store | undefined, key: string): Record<string, unknown> {
  try {
    const value = JSON.parse(storage?.getItem(key) ?? "null");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}

export function readJournal(storage: Store | undefined = store()): Journal {
  const journal: Journal = {};
  for (const [key, row] of Object.entries(readObject(storage, journalKey))) {
    const note = row as Partial<JournalNote> | null;
    if (!note || typeof note.text !== "string" || typeof note.title !== "string") continue;
    journal[key] = {
      text: note.text.slice(0, journalLimit), revisit: note.revisit === true, title: note.title,
      place: typeof note.place === "string" ? note.place : undefined,
      country: typeof note.country === "string" && /^[A-Z]{2}$/.test(note.country) ? note.country : undefined,
      updated: Number.isFinite(note.updated) ? note.updated! : 0,
    };
  }
  return journal;
}

// Empty notes that are not marked for a revisit are dropped. Returns false when the browser refuses to save.
export function saveJournalNote(key: string, note: JournalNote, storage: Store | undefined = store()): boolean {
  if (!storage) return false;
  try {
    const journal = readJournal(storage);
    if (note.text.trim() || note.revisit) journal[key] = { ...note, text: note.text.slice(0, journalLimit), updated: Date.now() };
    else delete journal[key];
    storage.setItem(journalKey, JSON.stringify(journal));
    return true;
  } catch { return false; }
}

export function clearJournal(storage: Store | undefined = store()): boolean {
  try { storage?.removeItem(journalKey); return !!storage; } catch { return false; }
}

// Quiz results per country, kept on this device and used to repeat what was missed.
export type QuizStats = Record<string, { asked: number; correct: number }>;

export function readQuiz(storage: Store | undefined = store()): QuizStats {
  const stats: QuizStats = {};
  for (const [country, row] of Object.entries(readObject(storage, quizKey))) {
    const r = row as { asked?: unknown; correct?: unknown } | null;
    if (/^[A-Z]{2}$/.test(country) && Number.isSafeInteger(r?.asked) && Number.isSafeInteger(r?.correct)
      && (r!.asked as number) > 0 && (r!.correct as number) >= 0 && (r!.correct as number) <= (r!.asked as number))
      stats[country] = { asked: r!.asked as number, correct: r!.correct as number };
  }
  return stats;
}

export function recordQuiz(country: string, correct: boolean, storage: Store | undefined = store()): boolean {
  if (!storage || !/^[A-Z]{2}$/.test(country)) return false;
  try {
    const stats = readQuiz(storage);
    const row = stats[country] ?? { asked: 0, correct: 0 };
    stats[country] = { asked: row.asked + 1, correct: row.correct + Number(correct) };
    storage.setItem(quizKey, JSON.stringify(stats));
    return true;
  } catch { return false; }
}

export function clearQuiz(storage: Store | undefined = store()): boolean {
  try { storage?.removeItem(quizKey); return !!storage; } catch { return false; }
}
