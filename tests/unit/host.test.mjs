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

test("teams keep suggestions private and finish once every team agrees", () => {
  const host = new HostRound([1, 2, 3, 4], { ...practice, teams: true }, { teams: [[1, 1], [2, 2], [3, 1], [4, 2]], watchers: [5] });
  const team = (updates, id) => updates.find(update => update.recipients?.includes(id)).packet;
  const first = host.receive(1, answer);
  assert.deepEqual(team(first, 1).proposals, [[1, { pin }]]);
  assert.deepEqual(team(first, 2).proposals, []);
  assert.deepEqual(team(first, 5), { kind: "progress", done: [], proposals: [], revision: 0, finished: [] });
  const foreign = host.receive(2, { kind: "select", id: 1 });
  assert.equal(team(foreign, 2).selected, undefined);
  assert.equal(team(foreign, 1).selected, 1);
  host.receive(1, confirm(team(first, 1).revision));
  const agreed = host.receive(3, confirm(team(first, 1).revision));
  assert.deepEqual(team(agreed, 4).finished, [1]);
  const other = { pin: { lat: 10, lng: 10 } };
  const proposal = team(host.receive(4, { kind: "answer", answer: other }), 2);
  host.receive(2, confirm(proposal.revision));
  assert.deepEqual(host.receive(4, confirm(proposal.revision)), [{ packet: { kind: "results",
    results: [[1, { pin }], [3, { pin }], [2, other], [4, other]] } }]);
});

test("a team whose members all leave no longer blocks the round", () => {
  const host = new HostRound([1, 2], { ...practice, teams: true }, { teams: [[1, 1], [2, 2]] });
  const proposal = host.receive(1, answer)[0].packet;
  host.receive(1, confirm(proposal.revision));
  assert.equal(host.leave(2).at(-1).packet.kind, "results");
});

test("watchers can follow and receive the state but never block or answer", () => {
  const host = new HostRound([1, 2], { ...street, bullseye: true }, { watchers: [3, 2] });
  assert.deepEqual(host.receive(3, { kind: "decline" }), []);
  assert.deepEqual(host.receive(3, { kind: "failed" }), []);
  assert.deepEqual(host.receive(3, ready), []);
  host.receive(1, ready);
  assert.deepEqual(host.receive(2, ready), [{ packet: { kind: "show" } }]);
  assert.deepEqual(host.receive(3, answer), []);
  host.receive(2, { kind: "probe", center: pin, radius: 250 }, pin);
  assert.deepEqual(host.receive(3, { kind: "watch", target: 2 }), [{ recipients: [2], packet: { kind: "followers", ids: [3] } }]);
  const view = { pano: "test", heading: 1, pitch: 0, zoom: 1 };
  assert.deepEqual(host.receive(2, { kind: "view", view }), [{ recipients: [3], packet: { kind: "view", view, author: 2 } }]);
  const state = host.receive(3, ready).map(update => update.packet.kind);
  assert.deepEqual(state, ["show", "circle", "progress"]);
  host.join(4);
  assert.deepEqual(host.receive(4, answer), []);
  assert.deepEqual(host.leave(3), [{ recipients: [2], packet: { kind: "followers", ids: [] } }]);
  host.receive(1, answer);
  host.receive(2, { kind: "answer", answer: { pin: { lat: 1, lng: 1 } } });
  const revision = host.receive(1, { kind: "select", id: 1 })[0].packet.revision;
  host.receive(1, confirm(revision));
  assert.equal(host.receive(2, confirm(revision))[0].packet.kind, "results");
});

test("the exploration relay passes the view in turn and skips players who leave", () => {
  let now = 0;
  const host = new HostRound([3, 1, 2], { ...street, coop: false, relay: 20 }, { watchers: [4], clock: () => now });
  const view = { pano: "test", heading: 1, pitch: 0, zoom: 1 };
  host.receive(1, ready);
  host.receive(2, ready);
  assert.deepEqual(host.receive(3, ready), [{ packet: { kind: "show" } },
    { packet: { kind: "relay", explorer: 1, turn: 0, turns: 3, remaining: 20000 } }]);
  assert.deepEqual(host.receive(2, { kind: "view", view }), []);
  assert.deepEqual(host.receive(1, { kind: "view", view }), [{ recipients: [3, 2, 4], packet: { kind: "view", view, author: 1 } }]);
  assert.deepEqual(host.receive(4, { kind: "watch", target: 1 }), []);
  now = 19999;
  assert.deepEqual(host.tick(), []);
  now = 20000;
  assert.deepEqual(host.tick(), [{ packet: { kind: "relay", explorer: 2, turn: 1, turns: 3, remaining: 20000 } }]);
  now = 25000;
  assert.deepEqual(host.receive(4, ready).find(u => u.packet.kind === "relay").packet.remaining, 15000);
  assert.deepEqual(host.leave(2)[0], { packet: { kind: "relay", explorer: 3, turn: 2, turns: 3, remaining: 20000 } });
  now = 45000;
  assert.deepEqual(host.tick(), [{ packet: { kind: "relay", explorer: 0, turn: 3, turns: 3, remaining: 0 } }]);
  assert.deepEqual(host.tick(), []);
  assert.deepEqual(host.receive(3, { kind: "view", view }), []);
});

test("the relay applies only to Street View rounds with an allowed turn length", () => {
  const practiceRelay = new HostRound([1, 2], { ...practice, relay: 20 });
  assert.deepEqual(practiceRelay.tick(), []);
  const odd = new HostRound([1], { ...street, relay: 7 });
  assert.deepEqual(odd.receive(1, ready), [{ packet: { kind: "show" } }]);
});

test("a confirmed versus answer still counts after its player leaves", () => {
  const host = new HostRound([1, 2, 3], { ...practice, coop: false });
  host.receive(2, answer);
  host.leave(2);
  host.receive(1, answer);
  assert.deepEqual(host.receive(3, answer), [{ packet: { kind: "results", results: [[1, { pin }], [3, { pin }], [2, { pin }]] } }]);
});

test("rounds without players return to the lobby and newcomers get the current players", () => {
  const host = new HostRound([2, 3], { ...practice, teams: true }, { teams: [[2, 1], [3, 2]], watchers: [1] });
  host.leave(3);
  host.join(3);
  assert.deepEqual(host.current(), [2]);
  assert.deepEqual(host.leave(2), [{ packet: { kind: "lobby" } }]);
  assert.deepEqual(host.receive(1, ready), []);
  const alone = new HostRound([2], practice);
  assert.deepEqual(alone.leave(2), []);
});

test("an agreed team answer still counts after the whole team leaves", () => {
  const host = new HostRound([1, 2], { ...practice, teams: true }, { teams: [[1, 1], [2, 2]] });
  const other = { pin: { lat: 1, lng: 1 } };
  const proposal = host.receive(2, { kind: "answer", answer: other }).find(u => u.recipients.includes(2)).packet;
  host.receive(2, confirm(proposal.revision));
  host.leave(2);
  const mine = host.receive(1, answer).find(u => u.recipients.includes(1)).packet;
  assert.deepEqual(host.receive(1, confirm(mine.revision)), [{ packet: { kind: "results", results: [[1, { pin }], [2, other]] } }]);
});
