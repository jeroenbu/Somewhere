import { Ballot, Bullseye, validAnswer, type Answer, type Point, type SearchCircle } from "../game/game.ts";
import type { StreetView } from "../panorama.ts";

export type Entry = [number, Answer];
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
  | { kind: "progress"; done: number[]; proposals: Entry[]; selected?: number; revision: number }
  | { kind: "results"; results: Entry[] };

export type Delivery = { packet: Update; recipients?: number[] };
type Rules = { mode: "practice" | "street"; coop: boolean; bullseye: boolean };

// Keep authoritative decisions separate from each player's display state.
export class HostRound {
  private phase: "loading" | "play" | "done";
  private players: Set<number>;
  private rules: Rules;
  private ballot = new Ballot();
  private bullseye = new Bullseye();
  private ready = new Set<number>();
  private watching = new Map<number, number>();

  constructor(players: Iterable<number>, rules: Rules) {
    this.players = new Set(players);
    this.rules = rules;
    this.phase = rules.mode === "practice" ? "play" : "loading";
  }

  receive(id: number, p: Request, actual?: Point): Delivery[] {
    if (!this.players.has(id) || this.phase === "done") return [];
    if (this.rules.mode === "street" && (p.kind === "failed" || (this.phase === "loading" && p.kind === "decline"))) {
      this.phase = "done";
      return [{ packet: { kind: "lobby", player: id } }];
    }
    if (this.phase === "loading") {
      if (p.kind !== "ready") return [];
      this.ready.add(id);
      return this.checkReady();
    }
    const { coop, mode, bullseye } = this.rules;
    if (coop && mode === "street") {
      if (p.kind === "watch") return this.watch(id, p.target);
      if (p.kind === "view" && p.view) {
        const recipients = this.followers(id);
        return recipients.length ? [{ recipients, packet: { kind: "view", view: p.view, author: id } }] : [];
      }
    }
    if (bullseye && p.kind === "probe" && actual) {
      const circle = this.bullseye.probe(id, p.center, p.radius, actual);
      return circle ? [{ packet: { kind: "circle", player: id, circle } }] : [];
    }
    if (p.kind === "answer" && validAnswer(p.answer)) {
      const { lat, lng } = p.answer.pin!;
      const answer = { pin: { lat, lng } };
      if (coop) this.ballot.propose(id, answer);
      else if (!this.ballot.votes.has(id)) this.ballot.votes.set(id, answer);
    } else if (p.kind === "select" && coop) this.ballot.select(p.id);
    else if (p.kind === "confirm" && coop) this.ballot.confirm(id, p.revision);
    else return [];
    return this.progress();
  }

  leave(id: number): Delivery[] {
    if (!this.players.delete(id) || this.phase === "done" || !this.players.size) return [];
    this.ready.delete(id);
    if (this.phase === "loading") return this.checkReady();
    this.ballot.leave(id);
    const updates = this.watch(id, 0);
    for (const viewer of this.followers(id)) this.watching.delete(viewer);
    return [...updates, ...this.progress()];
  }

  private checkReady(): Delivery[] {
    if (this.ready.size !== this.players.size) return [];
    this.phase = "play";
    return [{ packet: { kind: "show" } }];
  }

  private progress(): Delivery[] {
    const { votes, proposals, selected, revision } = this.ballot;
    if (votes.size === this.players.size) {
      this.phase = "done";
      return [{ packet: { kind: "results", results: [...votes] } }];
    }
    return [{ packet: { kind: "progress", done: [...votes.keys()], proposals: [...proposals], selected, revision } }];
  }

  private followers(id: number) {
    return [...this.watching].filter(([, target]) => target === id).map(([viewer]) => viewer);
  }

  private watch(id: number, target: number): Delivery[] {
    const previous = this.watching.get(id);
    if ((target !== 0 && !this.players.has(target)) || target === id || previous === target) return [];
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
