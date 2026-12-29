import { test } from "node:test";
import assert from "node:assert/strict";
import { Roster, randomToken, validToken } from "../../src/group/roster.ts";

const sequence = () => { let n = 0; return () => String(++n).padStart(32, "a"); };

test("rejoin tokens are random, single use and only valid for away seats", () => {
  assert.ok(validToken(randomToken()));
  assert.notEqual(randomToken(), randomToken());
  const roster = new Roster(sequence());
  const token = roster.add(2, "Gast");
  assert.equal(roster.rejoin(2, token), undefined, "a present seat cannot be taken over");
  roster.leave(2, true);
  assert.equal(roster.present(2), false);
  assert.equal(roster.rejoin(2, "b".repeat(32)), undefined);
  assert.equal(roster.rejoin(3, token), undefined);
  assert.equal(roster.rejoin("2", token), undefined);
  const fresh = roster.rejoin(2, token);
  assert.ok(validToken(fresh) && fresh !== token);
  roster.leave(2, true);
  assert.equal(roster.rejoin(2, token), undefined, "an old token is replaced");
  assert.ok(validToken(roster.rejoin(2, fresh)));
});

test("seats balance teams, separate spectators and drop away seats on request", () => {
  const roster = new Roster(sequence());
  roster.add(1, "Host");
  roster.add(2, "A");
  roster.add(3, "B", "spectator");
  roster.add(4, "C");
  assert.deepEqual(roster.teams(), [[1, 1], [2, 2], [4, 1]]);
  assert.deepEqual(roster.watchers(), [3]);
  roster.setRole(3, "player");
  roster.setTeam(3, 2);
  roster.leave(4, true);
  assert.deepEqual(roster.players(), [1, 2, 3]);
  assert.ok(roster.hasAway());
  assert.deepEqual(roster.rows().at(-1), [4, "C", "player", 1, true]);
  roster.forgetAway();
  roster.leave(3, false);
  assert.deepEqual(roster.rows().map(row => row[0]), [1, 2]);
  assert.equal(roster.hasAway(), false);
});
