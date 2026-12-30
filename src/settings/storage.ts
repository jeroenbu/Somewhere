import { curatedKey } from "../game/version.ts";
import { languageKey } from "../i18n/i18n.ts";
import { listStorage, readLists } from "../lists.ts";
import { validFavourites } from "../map-choice/choice.ts";
import { validGame } from "../scores/games.ts";
import { atlasPrefix, favouritesKey, journalKey, journalLimit, quizKey, recordKey, recoveryKey, settingsKey, startsKey, worldKey } from "./keys.ts";

export const choices = {
  theme: ["system", "light", "dark"],
  rounds: [1, 3, 5],
  movement: ["walk", "turn", "still"],
} as const;
export type Preferences = {
  theme: typeof choices.theme[number];
  rounds: typeof choices.rounds[number];
  movement: typeof choices.movement[number];
  largeMap: boolean;
};
export const defaults: Preferences = { theme: "system", rounds: 5, movement: "walk", largeMap: false };
const keys = [languageKey, listStorage, settingsKey, recordKey, startsKey, worldKey, curatedKey, journalKey, quizKey, favouritesKey];
const managed = (key: string) => keys.includes(key) || key.startsWith(atlasPrefix);
const natural = (value: unknown) => Number.isSafeInteger(value) && Number(value) >= 0;
const string = (value: unknown) => typeof value === "string";
function fields(value: unknown, names: string[]): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).every(key => names.includes(key));
}

export function validPreferences(value: unknown): value is Preferences {
  return fields(value, Object.keys(defaults)) && choices.theme.some(v => v === value.theme)
    && choices.rounds.some(v => v === value.rounds) && choices.movement.some(v => v === value.movement)
    && typeof value.largeMap === "boolean";
}

function point(p: unknown) {
  return fields(p, ["lat", "lng"]) && typeof p.lat === "number" && Math.abs(p.lat) <= 90 &&
    typeof p.lng === "number" && Math.abs(p.lng) <= 180;
}

function visit(v: unknown) {
  const flags = ["favorite", "wishlist", "photo", "individual", "meta", "correct"];
  const texts = ["note", "pano", "clue", "province"];
  const counts = ["hints", "steps", "jumpCost"];
  const numbers = ["year", "guessedYear", "km"];
  return fields(v, ["title", "played", "world", "actual", "guess", "game", "stages", "answer", ...texts, ...flags, ...counts, ...numbers])
    && string(v.title) && string(v.played) && Number.isFinite(Date.parse(v.played))
    && (v.world === undefined || (fields(v.world, ["place", "country"]) && string(v.world.place)
      && string(v.world.country) && /^[A-Z]{2}$/.test(v.world.country)))
    && texts.every(key => v[key] === undefined || string(v[key]))
    && (v.game === undefined || validGame(v.game))
    && (v.answer === undefined || (string(v.answer) && /^[A-Z]{2}$/.test(String(v.answer))))
    && (v.stages === undefined || (Array.isArray(v.stages) && v.stages.length === 2 && v.stages.every(natural) && v.stages[0] <= v.stages[1]))
    && [v.actual, v.guess].every(p => p === undefined || point(p))
    && flags.every(key => v[key] === undefined || typeof v[key] === "boolean")
    && counts.every(key => v[key] === undefined || natural(v[key]))
    && numbers.every(key => v[key] === undefined || Number.isFinite(v[key]))
    && (v.km === undefined || Number(v.km) >= 0);
}

function valid(key: string, value: unknown) {
  switch (key) {
    case settingsKey: return validPreferences(value);
    case languageKey: return ["nl", "en", "de", "fr"].some(v => v === value);
    case recordKey: return natural(value);
    case favouritesKey: return validFavourites(value);
    case startsKey: return Array.isArray(value) && value.every(point);
    case worldKey: return Array.isArray(value) && value.every(natural);
    case curatedKey: return Array.isArray(value) && value.every(string);
    case journalKey:
      return !!value && typeof value === "object" && !Array.isArray(value) &&
        Object.entries(value).every(([id, note]) => id && !Object.hasOwn(Object.prototype, id)
          && fields(note, ["text", "title", "country", "place", "revisit", "updated"])
          && string(note.text) && note.text.length <= journalLimit && string(note.title)
          && (note.country === undefined || (string(note.country) && /^[A-Z]{2}$/.test(note.country)))
          && (note.place === undefined || string(note.place)) && typeof note.revisit === "boolean" && natural(note.updated));
    case quizKey:
      return !!value && typeof value === "object" && !Array.isArray(value) &&
        Object.entries(value).every(([country, row]) => /^[A-Z]{2}$/.test(country)
          && fields(row, ["asked", "correct"]) && natural(row.asked) && Number(row.asked) > 0 && natural(row.correct)
          && Number(row.correct) <= Number(row.asked));
    case listStorage: {
      const { lists, rows } = readLists(JSON.stringify(value));
      return lists.length === rows.length && rows.every(row => fields(row, ["id", "name", "keys"]));
    }
    default: return key.startsWith(atlasPrefix) && /^[\w-]+$/.test(key.slice(atlasPrefix.length)) && visit(value);
  }
}

type Snapshot = Map<string, string>;
function snapshot(storage: Storage, atlasOnly = false): Snapshot {
  const data: Snapshot = new Map();
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)!;
    if (atlasOnly ? key.startsWith(atlasPrefix) : managed(key)) data.set(key, storage.getItem(key)!);
  }
  return data;
}

const format = "somewhere";
const version = 1;
export function exportData(storage: Storage, allowPartial?: (skipped: number) => boolean) {
  if (storage.getItem(recoveryKey) !== null) throw new RollbackError();
  const { parsed, unreadable } = parseSnapshot(snapshot(storage));
  if (unreadable && (!parsed.size || !allowPartial?.(unreadable))) throw Error("Incomplete backup");
  return JSON.stringify({ format, version, data: Object.fromEntries(parsed) }, null, 2);
}

function parseSnapshot(data: Snapshot) {
  const parsed = new Map<string, unknown>();
  let unreadable = 0;
  for (const [key, raw] of data) {
    try {
      const value = key === languageKey ? raw : JSON.parse(raw);
      if (valid(key, value)) parsed.set(key, value);
      else unreadable++;
    } catch { unreadable++; }
  }
  return { parsed, unreadable };
}

function summary(data: Snapshot) {
  const { parsed, unreadable } = parseSnapshot(data);
  const count = (key: string) => Object.keys(parsed.get(key) ?? {}).length;
  const settings = parsed.get(settingsKey);
  return {
    unreadable,
    visits: [...data.keys()].filter(k => k.startsWith(atlasPrefix)).length,
    lists: count(listStorage),
    favourites: count(favouritesKey),
    journal: count(journalKey),
    quiz: count(quizKey),
    best: Number(parsed.get(recordKey) ?? 0),
    language: String(parsed.get(languageKey) ?? "nl"),
    settings: validPreferences(settings) ? settings : defaults,
    history: count(startsKey) + count(worldKey) + count(curatedKey),
  };
}

export class RollbackError extends Error {}
export class ConflictError extends Error {}
export class RecoverySpaceError extends Error {}

// Only changed keys are journalled. Null denotes a key absent before the import.
// Validate the complete journal before touching storage. Old values are opaque
// strings because a good backup may be replacing damaged local records.
export function recoverImport(storage: Storage): boolean {
  const raw = storage.getItem(recoveryKey);
  if (raw === null) return false;
  let rows: unknown;
  try { rows = JSON.parse(raw); } catch { throw new RollbackError(); }
  if (!Array.isArray(rows) || !rows.length) throw new RollbackError();
  const previous = new Map<string, string | null>();
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 2 || !string(row[0]) || (!managed(row[0]) && !/^somewhere\.(world|curated)\.recent\.v[0-9]+$/.test(row[0]))
      || previous.has(row[0]) || !(row[1] === null || string(row[1]))) throw new RollbackError();
    previous.set(row[0], row[1]);
  }
  // Release space before restoring. Both passes can safely be restarted.
  for (const [key, value] of previous) if (storage.getItem(key) !== value) storage.removeItem(key);
  for (const [key, value] of previous) {
    if (value !== null && storage.getItem(key) !== value) storage.setItem(key, value);
  }
  storage.removeItem(recoveryKey);
  return true;
}

function replace(storage: Storage, before: Snapshot, after: Snapshot) {
  for (const key of before.keys()) if (!after.has(key)) storage.removeItem(key);
  for (const [key, value] of after) if (storage.getItem(key) !== value) storage.setItem(key, value);
}

export function previewImport(storage: Storage, raw: string) {
  if (storage.getItem(recoveryKey) !== null) throw new RollbackError();
  const file: unknown = JSON.parse(raw);
  const atlasOnly = Array.isArray(file);
  const after: Snapshot = new Map();
  if (atlasOnly) {
    // Migrate the original atlas download, which did not include storage IDs.
    if (!file.length || !file.every(visit)) throw Error("Invalid atlas");
    for (const row of file) after.set(atlasPrefix + crypto.randomUUID(), JSON.stringify(row));
  } else {
    if (!fields(file, ["format", "version", "data"]) || file.format !== format || file.version !== version
      || !file.data || typeof file.data !== "object" || Array.isArray(file.data)) throw Error("Unsupported backup");
    for (const [key, value] of Object.entries(file.data)) {
      if (!valid(key, value)) throw Error("Invalid record");
      after.set(key, key === languageKey ? String(value) : JSON.stringify(value));
    }
  }
  const before = snapshot(storage, atlasOnly);
  return {
    atlasOnly, before: summary(before), after: summary(after),
    apply() {
      if (storage.getItem(recoveryKey) !== null) throw new RollbackError();
      const latest = snapshot(storage, atlasOnly);
      if (latest.size !== before.size || [...before].some(([k, v]) => latest.get(k) !== v)) throw new ConflictError();
      const changes = [...new Set([...before.keys(), ...after.keys()])].filter(key => before.get(key) !== after.get(key));
      if (!changes.length) return;
      const journal = JSON.stringify(changes.map(key => [key, before.get(key) ?? null]));
      try {
        storage.setItem(recoveryKey, journal);
        if (storage.getItem(recoveryKey) !== journal) throw new RecoverySpaceError();
      } catch { throw new RecoverySpaceError(); }
      try {
        replace(storage, before, after);
        storage.removeItem(recoveryKey);
      } catch (error) {
        try { recoverImport(storage); } catch { throw new RollbackError(); }
        throw error;
      }
    },
  };
}
