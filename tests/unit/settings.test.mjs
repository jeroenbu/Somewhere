import test from "node:test";
import assert from "node:assert/strict";
import { ConflictError, defaults, exportData, previewImport, recoverImport, RecoverySpaceError, RollbackError } from "../../src/settings/storage.ts";
import { atlasPrefix, journalKey, quizKey, favouritesKey, recordKey, recoveryKey, settingsKey, startsKey, worldKey } from "../../src/settings/keys.ts";
import { languageKey } from "../../src/i18n/i18n.ts";
import { listStorage } from "../../src/lists.ts";
import { curatedKey } from "../../src/game/version.ts";

class Store extends Map {
  get length() { return this.size; }
  key(index) { return [...this.keys()][index]; }
  getItem(key) { return this.get(key) ?? null; }
  setItem(key, value) { this.set(key, value); }
  removeItem(key) { this.delete(key); }
}

const visit = { title: "Test", played: "2025-01-01T10:00:00Z", favorite: true, wishlist: false,
  actual: { lat: 1, lng: -2 }, note: "☀", hints: 1, steps: 2, world: { place: "Test", country: "NL" } };
const data = {
  [languageKey]: "fr", [recordKey]: 3, [settingsKey]: { ...defaults, largeMap: true },
  [atlasPrefix + "one"]: visit, [atlasPrefix + "two"]: { title: "New", played: visit.played, favorite: false, wishlist: false, near: { lat: 1.1, lng: -2.1 }, pano: "p" },
  // Starts from before panorama IDs were kept stay valid.
  [startsKey]: [visit.actual, { lat: 1, lng: 2, pano: "p" }], [worldKey]: [1], [curatedKey]: ["Test"],
  [listStorage]: [{ id: "one", name: "One", keys: ["C:NL"] }],
  [journalKey]: { one: { title: "Test", text: "Dunes", revisit: true, updated: 1 } },
  [quizKey]: { NL: { asked: 3, correct: 2 } },
  [favouritesKey]: ["C:NL", "K:Europe"],
};
const played = { ...visit, pano: "abc", clue: "stadsrand", province: "Zeeland", regionNames: ["Zeeland", "Zeeland", "Zeeland", "Seeland", "Zélande"], stages: [1, 2], correct: false, answer: "BE",
  game: { id: "g", kind: "solo", round: 1, rounds: 3, map: "C:NL", mapName: "Nederland", level: "easy", movement: "walk", format: "zoom", timer: 60, budget: 35, halfScore: 17.5 } };
const backup = (values, version = 1) => JSON.stringify({ format: "somewhere", version, data: values });

test("preview is read-only and replacement round trips only known personal data", () => {
  const local = new Store([["other", "yes"], ["somewhere.unknown", "keep"], [atlasPrefix + "old", JSON.stringify(visit)]]);
  const initial = new Map(local);
  const preview = previewImport(local, backup(data));
  assert.deepEqual(new Map(local), initial);
  assert.equal(preview.after.history, 4);
  assert.equal(preview.after.lists, 1);
  assert.equal(preview.after.journal, 1);
  assert.equal(preview.after.quiz, 1);
  assert.equal(preview.after.favourites, 2);
  assert.equal(preview.after.settings.largeMap, true);
  preview.apply();
  assert.equal(local.has(atlasPrefix + "old"), false);
  assert.equal(local.get("other"), "yes");
  assert.equal(local.get("somewhere.unknown"), "keep");
  assert.equal(local.get(languageKey), "fr");
  assert.deepEqual(JSON.parse(exportData(local)), JSON.parse(backup(data)));
});

test("original atlas arrays migrate without touching other data", () => {
  const local = new Store([[languageKey, "de"], [atlasPrefix + "old", JSON.stringify(visit)]]);
  const plan = previewImport(local, JSON.stringify([visit, visit]));
  assert.equal(plan.atlasOnly, true);
  plan.apply();
  assert.equal(local.get(languageKey), "de");
  assert.equal(local.has(atlasPrefix + "old"), false);
  assert.deepEqual([...local.values()].slice(1), [JSON.stringify(visit), JSON.stringify(visit)]);
});

test("reject malformed or unsupported files without writes", () => {
  const local = new Store([[recordKey, "9"]]);
  for (const raw of ["{", "[]", "null", backup(data, 2), backup({ unknown: 1 }), backup({ [worldKey]: ["0"] }),
    backup({ [journalKey]: { one: { text: [] } } }), backup({ [quizKey]: { NL: { asked: 1, correct: 2 } } }),
    backup({ [quizKey]: { NL: { asked: 0, correct: 0 } } }), backup({ [recordKey]: -1 }), backup({ [favouritesKey]: ["C:NL", "C:NL"] }), backup({ [favouritesKey]: [1] }), backup({ [languageKey]: "other" }), backup({ [listStorage]: [{ id: "draft" }] }),
    backup({ [settingsKey]: { ...defaults, rounds: 2 } }), backup({ [settingsKey]: { ...defaults, theme: "bad" } }),
    backup({ [atlasPrefix + "one"]: { ...visit, hints: "1" } }), backup({ [startsKey]: [{ lat: 91, lng: 1 }] }), backup({ [startsKey]: [{ lat: 1, lng: 1, pano: 5 }] }),
    backup({ [startsKey]: [{ lat: 1, lng: 1, actual: 1 }] }), backup({ [atlasPrefix + "one"]: { ...visit, near: { lat: 91, lng: 0 } } }),
    JSON.stringify([{ ...visit, world: { country: "NL" } }]), JSON.stringify([{ ...visit, note: {} }])]) {
    assert.throws(() => previewImport(local, raw));
  }
  assert.deepEqual([...local], [[recordKey, "9"]]);
});

test("concurrent changes cancel replacement", () => {
  const local = new Store();
  const plan = previewImport(local, backup(data));
  local.set(recordKey, "10");
  assert.throws(plan.apply, ConflictError);
  assert.deepEqual([...local], [[recordKey, "10"]]);
});

test("quota failure restores removed and overwritten records byte for byte", () => {
  const local = new Store([[languageKey, "nl"], [atlasPrefix + "old", JSON.stringify(visit, null, 2)], ["other", "keep"]]);
  const before = new Map(local);
  const plan = previewImport(local, backup(data));
  local.setItem = (key, value) => {
    if (key === settingsKey) throw Error("quota");
    local.set(key, value);
  };
  assert.throws(plan.apply, /quota/);
  assert.deepEqual(new Map(local), before);
  local.setItem = () => { throw Error("blocked"); };
  assert.throws(plan.apply, RecoverySpaceError);
  assert.deepEqual(new Map(local), before);
});

test("a valid backup can replace damaged local JSON", () => {
  const local = new Store([listStorage, settingsKey, journalKey, quizKey, startsKey, recordKey, atlasPrefix + "bad"]
    .map(key => [key, "{"]));
  const plan = previewImport(local, backup(data));
  assert.equal(plan.before.unreadable, local.size);
  plan.apply();
  assert.deepEqual(JSON.parse(exportData(local)).data, data);
});

test("recovery restarts after interruption during import or rollback", () => {
  const local = new Store([[settingsKey, "{"], [languageKey, "de"], [atlasPrefix + "old", "bad"], ["other", "safe"]]);
  const before = new Map(local);
  let interrupted;
  local.setItem = (key, value) => {
    if (key === settingsKey || interrupted) {
      interrupted ??= new Store(local);
      throw Error("blocked");
    }
    local.set(key, value);
  };
  assert.throws(previewImport(local, backup(data)).apply, RollbackError);
  for (const state of [interrupted, local]) {
    assert.ok(state.has(recoveryKey));
    assert.throws(() => previewImport(state, backup(data)), RollbackError);
    assert.throws(() => exportData(state), RollbackError);
    delete state.setItem;
    assert.equal(recoverImport(state), true);
    assert.equal(recoverImport(state), false);
    assert.deepEqual(new Map(state), before);
  }
});

test("invalid recovery journals never change any key", () => {
  for (const invalid of [["other", null], [recoveryKey, null], [settingsKey, {}], [recordKey, "2"]]) {
    const raw = JSON.stringify([[recordKey, "1"], invalid]);
    const state = new Store([[recordKey, "5"], ["other", "safe"], [recoveryKey, raw]]);
    const before = new Map(state);
    assert.throws(() => recoverImport(state), RollbackError);
    assert.deepEqual(new Map(state), before);
  }
});

test("Only an explicit partial export skips broken records and leaves them in place", () => {
  const state = new Store([[recordKey, "5"], [atlasPrefix + "broken", "{"]]);
  assert.throws(() => exportData(state));
  assert.throws(() => exportData(state, () => false));
  assert.deepEqual(JSON.parse(exportData(state, n => n === 1)).data, { [recordKey]: 5 });
  assert.equal(state.get(atlasPrefix + "broken"), "{");
});

test("Interrupted history updates survive catalogue version changes", () => {
  const previous = "somewhere.world.recent.v0";
  const state = new Store([[recoveryKey, JSON.stringify([[previous, "[42]"]])]]);
  assert.ok(recoverImport(state));
  assert.equal(state.get(previous), "[42]");
  state.set(recoveryKey, "{");
  assert.throws(() => recoverImport(state), RollbackError);
  assert.equal(state.get(recoveryKey), "{");
});

test("backups carry the scoreboard details of a round and reject malformed ones", () => {
  const key = atlasPrefix + "one";
  const local = new Store();
  previewImport(local, backup({ [key]: played })).apply();
  assert.deepEqual(JSON.parse(local.get(key)), played);
  for (const change of [{ pano: 1 }, { stages: [3, 2] }, { stages: [1] }, { regionNames: "Zeeland" }, { regionNames: [1] }, { correct: "yes" }, { answer: "Belgium" },
    { game: { ...played.game, round: 0 } }, { game: { ...played.game, kind: "other" } }, { game: { ...played.game, extra: 1 } },
    { game: { ...played.game, toString: 1 } }, { game: [] }, { game: null }])
    assert.throws(() => previewImport(local, backup({ [key]: { ...played, ...change } })), undefined, JSON.stringify(change));
});
