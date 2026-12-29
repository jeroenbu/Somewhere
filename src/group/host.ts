import { Ballot, Bullseye, validAnswer, type Answer, type Point, type SearchCircle } from "../game/game.ts";
import type { StreetView } from "../panorama.ts";

export type Entry = [number, Answer];
export type Team = 1 | 2;
export const relayTurns = [0, 20, 40, 60];

export type Request =
  | { kind: "ready" | "decline" | "failed" }
  | { kind: "watch"; target: number }
  | { kind: "view"; view: StreetView }
  | { kind: "probe"; center: Point; radius: number }
  | { kind: "answer"; answer: Answer }
  | { kind: "select"; id: number }
  | { kind: "confirm"; revision: number };

export type Update =
  | { kind: "lobby"; player?: number }
  | { kind: "show" }
  | { kind: "followers"; ids: number[] }
  | { kind: "view"; view: StreetView; author: number }
  | { kind: "circle"; player: number; circle: SearchCircle }
  | { kind: "relay"; explorer: number; remaining: number; turn: number; turns: number }
  | { kind: "progress"; done: number[]; proposals: Entry[]; selected?: number; revision: number; finished?: Team[] }
  | { kind: "results"; results: Entry[]; actual?: Point };

export type Delivery = { packet: Update; recipients?: number[] };
export type Rules = { mode: "practice" | "street"; coop: boolean; bullseye: boolean; teams?: boolean; relay?: number };
// Watchers are spectators, the guiding host and players who rejoin during a round.
export type Cast = { teams?: Iterable<[number, Team]>; watchers?: Iterable<number>; clock?: () => number };

// Keep authoritative decisions separate from each player's display state.
export class HostRound {
  private phase: "loading" | "play" | "done";
  private players: Set<number>;
  private watchers: Set<number>;
  private teams: Map<number, Team>;
  private rules: Rules;
  private clock: () => number;
  private ballots = new Map<Team | 0, Ballot>();
  private bullseye = new Bullseye();
  private ready = new Set<number>();
  private watching = new Map<number, number>();
  // Confirmed answers stay in the result when a versus player or a whole team leaves.
  private departed = new Map<number, Answer>();
  private order: number[] = [];
  private turn = -1;
  private deadline = 0;

  constructor(players: Iterable<number>, rules: Rules, cast: Cast = {}) {
    this.players = new Set(players);
    this.watchers = new Set([...cast.watchers ?? []].filter(id => !this.players.has(id)));
    this.rules = { ...rules, relay: rules.mode === "street" && relayTurns.includes(rules.relay ?? 0) ? rules.relay : 0 };
    const assigned = new Map(cast.teams ?? []);
    this.teams = new Map([...this.players].map(id => [id, assigned.get(id) === 2 ? 2 : 1]));
    this.clock = cast.clock ?? (() => Date.now());
    this.phase = rules.mode === "practice" ? "play" : "loading";
  }

  private ballot(id: number) {
    const key = this.rules.teams ? this.teams.get(id)! : 0;
    if (!this.ballots.has(key)) this.ballots.set(key, new Ballot());
    return this.ballots.get(key)!;
  }

  receive(id: number, p: Request, actual?: Point): Delivery[] {
    if (this.phase === "done") return [];
    if (this.watchers.has(id)) return this.watcher(id, p);
    if (!this.players.has(id)) return [];
    if (this.rules.mode === "street" && (p.kind === "failed" || (this.phase === "loading" && p.kind === "decline"))) {
      this.phase = "done";
      return [{ packet: { kind: "lobby", player: id } }];
    }
    if (this.phase === "loading") {
      if (p.kind !== "ready") return [];
      this.ready.add(id);
      return this.checkReady();
    }
    if (p.kind === "watch") return this.watch(id, p.target);
    if (p.kind === "view") return this.view(id, p.view);
    const { coop, bullseye } = this.rules;
    if (bullseye && p.kind === "probe" && actual) {
      const circle = this.bullseye.probe(id, p.center, p.radius, actual);
      return circle ? [{ packet: { kind: "circle", player: id, circle } }] : [];
    }
    const ballot = this.ballot(id);
    if (p.kind === "answer" && validAnswer(p.answer)) {
      const { lat, lng } = p.answer.pin!;
      const answer = { pin: { lat, lng } };
      if (coop) ballot.propose(id, answer);
      else if (!ballot.votes.has(id)) ballot.votes.set(id, answer);
    } else if (p.kind === "select" && coop) ballot.select(p.id);
    else if (p.kind === "confirm" && coop) ballot.confirm(id, p.revision);
    else return [];
    return this.progress();
  }

  // Watchers never block the round. A ready watcher receives the current state.
  private watcher(id: number, p: Request): Delivery[] {
    if (p.kind === "watch") return this.watch(id, p.target);
    if (p.kind !== "ready" || this.phase !== "play" || !this.players.size) return [];
    const recipients = [id];
    const updates: Delivery[] = [{ recipients, packet: { kind: "show" } }];
    for (const [player, circle] of this.bullseye.circles) {
      if (this.players.has(player)) updates.push({ recipients, packet: { kind: "circle", player, circle } });
    }
    if (this.turn >= 0) updates.push({ recipients, packet: this.relayPacket() });
    const view = this.progress().find(update => !update.recipients || update.recipients.includes(id));
    if (view) updates.push({ recipients, packet: view.packet });
    return updates;
  }

  // Current players, for guests who arrive during the round.
  current() {
    return [...this.players];
  }

  join(id: number) {
    if (this.phase !== "done" && !this.players.has(id)) this.watchers.add(id);
  }

  leave(id: number): Delivery[] {
    const watcher = this.watchers.delete(id);
    if (watcher) {
      const updates = this.watch(id, 0);
      return this.phase === "done" ? [] : updates;
    }
    if (!this.players.delete(id) || this.phase === "done") return [];
    if (!this.players.size) {
      // A guide or spectators alone cannot finish the round.
      this.phase = "done";
      return this.watchers.size ? [{ packet: { kind: "lobby" } }] : [];
    }
    this.ready.delete(id);
    const ballot = this.ballot(id);
    const vote = ballot.votes.get(id);
    const team = [...this.players].filter(other => this.teams.get(other) === this.teams.get(id));
    if (vote && (!this.rules.coop || (this.rules.teams && !team.length))) this.departed.set(id, vote);
    if (this.phase === "loading") return this.checkReady();
    this.ballot(id).leave(id);
    const updates = this.watch(id, 0);
    for (const viewer of this.followers(id)) this.watching.delete(viewer);
    if (this.explorer() === id) updates.push(...this.advance());
    return [...updates, ...this.progress()];
  }

  // Call regularly. The host clock decides when each exploration turn ends.
  tick(): Delivery[] {
    if (this.phase !== "play" || this.turn < 0 || this.turn >= this.order.length) return [];
    return this.clock() >= this.deadline ? this.advance() : [];
  }

  private explorer() {
    return this.order[this.turn] ?? 0;
  }

  private advance(): Delivery[] {
    do this.turn++;
    while (this.turn < this.order.length && !this.players.has(this.explorer()));
    this.deadline = this.clock() + this.rules.relay! * 1000;
    return [{ packet: this.relayPacket() }];
  }

  private relayPacket(): Update {
    const done = this.turn >= this.order.length;
    return { kind: "relay", explorer: this.explorer(), turn: Math.min(this.turn, this.order.length),
      turns: this.order.length, remaining: done ? 0 : Math.max(0, this.deadline - this.clock()) };
  }

  private checkReady(): Delivery[] {
    if (this.ready.size !== this.players.size) return [];
    this.phase = "play";
    const updates: Delivery[] = [{ packet: { kind: "show" } }];
    if (this.rules.relay) {
      this.order = [...this.players].sort((a, b) => a - b);
      this.turn = 0;
      this.deadline = this.clock() + this.rules.relay * 1000;
      updates.push({ packet: this.relayPacket() });
    }
    return updates;
  }

  private groups() {
    const keys = this.rules.teams ? [...new Set(this.teams.values())].sort() : [0 as const];
    return keys.map(key => ({ key, members: [...this.players].filter(id => !this.rules.teams || this.teams.get(id) === key) }))
      .filter(group => group.members.length);
  }

  private progress(): Delivery[] {
    const groups = this.groups().map(group => ({ ...group, ballot: this.ballot(group.members[0]) }));
    const complete = (group: typeof groups[number]) => group.members.every(id => group.ballot.votes.has(id));
    if (groups.every(complete)) {
      this.phase = "done";
      const results = groups.flatMap(({ members, ballot }) => members.map((id): Entry => [id, ballot.votes.get(id)!]));
      results.push(...this.departed);
      return [{ packet: { kind: "results", results } }];
    }
    const summary = ({ ballot }: typeof groups[number]) => ({ done: [...ballot.votes.keys()],
      proposals: [...ballot.proposals], selected: ballot.selected, revision: ballot.revision });
    if (!this.rules.teams) return [{ packet: { kind: "progress", ...summary(groups[0]) } }];
    // Team suggestions stay within the team. Others only learn which teams have agreed.
    const finished = groups.filter(complete).map(group => group.key as Team);
    const updates: Delivery[] = groups.map(group => ({ recipients: group.members,
      packet: { kind: "progress", ...summary(group), finished } }));
    const others = [...this.watchers];
    if (others.length) updates.push({ recipients: others, packet: { kind: "progress", done: [], proposals: [], revision: 0, finished } });
    return updates;
  }

  private followers(id: number) {
    return [...this.watching].filter(([, target]) => target === id).map(([viewer]) => viewer);
  }

  private canWatch(viewer: number, target: number) {
    const { coop, teams, relay, mode } = this.rules;
    if (mode !== "street" || relay || viewer === target || !this.players.has(target)) return false;
    if (teams) return this.players.has(viewer) && this.teams.get(viewer) === this.teams.get(target);
    return coop;
  }

  private view(id: number, view: StreetView): Delivery[] {
    if (!view || this.rules.mode !== "street") return [];
    if (this.rules.relay) {
      if (id !== this.explorer()) return [];
      const recipients = [...this.players, ...this.watchers].filter(other => other !== id);
      return recipients.length ? [{ recipients, packet: { kind: "view", view, author: id } }] : [];
    }
    const recipients = this.followers(id);
    return recipients.length ? [{ recipients, packet: { kind: "view", view, author: id } }] : [];
  }

  private watch(id: number, target: number): Delivery[] {
    const previous = this.watching.get(id);
    if ((target !== 0 && !this.canWatch(id, target)) || previous === target) return [];
    if (target) this.watching.set(id, target);
    else this.watching.delete(id);
    const updates: Delivery[] = [];
    for (const player of [previous, target]) {
      if (player) updates.push({ recipients: [player], packet: { kind: "followers", ids: this.followers(player) } });
    }
    return updates;
  }
}

// A versus result received from the host must never replace our confirmed pin.
export function personalResults(results: Entry[], me: number, submitted: Point) {
  return results.map(([id, answer]): Entry => [id, id === me ? { pin: submitted } : answer]);
}
