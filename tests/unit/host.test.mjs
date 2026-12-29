import { test } from "node:test";
import assert from "node:assert/strict";
import { HostRound, personalResults } from "../../src/group/host.ts";

const street = { mode: "street", coop: true, bullseye: false };
const practice = { ...street, mode: "practice" };
const ready = { kind: "ready" };
const pin = { lat: 52, lng: 4 };
const answer = { kind: "answer", answer: { pin } };
const confirm = revision => ({ kind: "confirm", revision });

test("only current players can start and the last pending guest can leave", () => {
  const host = new HostRound([1, 2, 3], street);
  for (const id of [1, 1, 2, 99]) assert.deepEqual(host.receive(id, ready), []);
  assert.deepEqual(host.receive(1, answer), []);
  assert.deepEqual(host.leave(3), [{ packet: { kind: "show" } }]);
  assert.deepEqual(host.receive(3, answer), []);
  assert.deepEqual(host.receive(1, ready), []);
  assert.deepEqual(host.receive(2, { kind: "decline" }), []);
  assert.deepEqual(host.receive(2, { kind: "failed" }), [{ packet: { kind: "lobby", player: 2 } }]);
  assert.deepEqual(host.receive(1, answer), []);
});

test("declining before play ends the round for everyone", () => {
  const host = new HostRound([1, 2], street);
  assert.deepEqual(host.receive(2, { kind: "decline" }), [{ packet: { kind: "lobby", player: 2 } }]);
  assert.deepEqual(host.leave(2), []);
  assert.deepEqual(host.receive(1, ready), []);
});

test("a new selection clears votes and a departing proposer invalidates confirmations", () => {
  const host = new HostRound([1, 2, 3], practice);
  const progress = (id, command) => host.receive(id, command)[0].packet;
  progress(1, answer);
  const second = progress(2, answer);
  assert.equal(second.selected, 2);
  assert.deepEqual(progress(3, confirm(second.revision)).done, [3]);
  const chosen = progress(1, { kind: "select", id: 1 });
  assert.deepEqual(chosen.done, []);
  assert.deepEqual(progress(3, confirm(second.revision)).done, []);
  assert.deepEqual(progress(3, confirm(chosen.revision)).done, [3]);
  const left = host.leave(1)[0].packet;
  assert.equal(left.selected, undefined);
  assert.deepEqual(left.done, []);
  assert.deepEqual(left.proposals, [[2, { pin }]]);
  const next = progress(2, { kind: "select", id: 2 });
  progress(2, confirm(next.revision));
  assert.equal(progress(3, confirm(next.revision)).kind, "results");
  assert.deepEqual(host.receive(2, answer), []);
});

test("versus keeps the first valid submission private until everyone remaining is ready", () => {
  const host = new HostRound([1, 2, 3], { ...practice, coop: false });
  assert.deepEqual(host.receive(1, { kind: "answer", answer: { pin: { lat: 100, lng: 3 } } }), []);
  const progress = host.receive(1, answer)[0].packet;
  assert.deepEqual(progress.proposals, []);
  assert.deepEqual(progress.done, [1]);
  host.receive(1, { kind: "answer", answer: { pin: { lat: 0, lng: 0 } } });
  host.receive(2, answer);
  assert.deepEqual(host.leave(3), [{ packet: { kind: "results", results: [[1, { pin }], [2, { pin }]] } }]);
});

test("versus uses the local submitted pin even if the host returns another one", () => {
  const other = { pin: { lat: 0, lng: 0 } };
  assert.deepEqual(personalResults([[1, other], [2, other]], 2, pin), [[1, other], [2, { pin }]]);
});

test("followers are visible to the target, and only subscribers receive their view", () => {
  const host = new HostRound([1, 2, 3, 4], street);
  const watch = (id, target) => host.receive(id, { kind: "watch", target });
  const followers = (player, ids) => ({ recipients: [player], packet: { kind: "followers", ids } });
  const update = { kind: "view", view: { pano: "test", heading: 90, pitch: 0, zoom: 1 } };
  for (const id of [1, 2, 3, 4]) host.receive(id, ready);
  assert.deepEqual(watch(1, 1), []);
  assert.deepEqual(watch(1, 99), []);
  assert.deepEqual(host.receive(2, update), []);
  assert.deepEqual(watch(3, 2), [followers(2, [3])]);
  assert.deepEqual(host.receive(2, update), [{ recipients: [3], packet: { ...update, author: 2 } }]);
  assert.deepEqual(watch(1, 2), [followers(2, [3, 1])]);
  assert.deepEqual(watch(3, 4), [followers(2, [1]), followers(4, [3])]);
  assert.deepEqual(watch(1, 0), [followers(2, [])]);
  assert.deepEqual(host.receive(2, update), []);
  assert.deepEqual(host.leave(3)[0], followers(4, []));
  assert.deepEqual(host.receive(4, update), []);
  watch(4, 2);
  host.leave(2);
  assert.deepEqual(watch(4, 1), [followers(1, [4])]);
});

test("Bullseye accepts one valid probe per player, practice does not share views", () => {
  const host = new HostRound([1, 2], { ...practice, bullseye: true });
  const probe = { kind: "probe", center: pin, radius: 250 };
  assert.deepEqual(host.receive(1, { kind: "watch", target: 2 }), []);
  assert.deepEqual(host.receive(2, { ...probe, radius: 42 }, pin), []);
  assert.equal(host.receive(2, probe, pin)[0].packet.circle.hit, true);
  assert.deepEqual(host.receive(2, probe, pin), []);
});
