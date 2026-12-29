import type { Team } from "./host.ts";

export type Role = "player" | "spectator";
export type RosterRow = [id: number, name: string, role: Role, team: Team, away: boolean];
type Seat = { name: string; role: Role; team: Team; away: boolean; token: string };

export function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

export function validToken(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{32}$/.test(value);
}

function sameToken(a: string, b: string) {
  let difference = a.length ^ b.length;
  for (let i = 0; i < Math.min(a.length, b.length); i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

// The host keeps each seat with a secret so a disconnected guest can return
// through a fresh invitation. Each successful rejoin replaces the secret.
export class Roster {
  private seats = new Map<number, Seat>();
  private token: () => string;
  constructor(token = randomToken) {
    this.token = token;
  }

  add(id: number, name: string, role: Role = "player") {
    const counts = [1, 2].map(team => [...this.seats.values()].filter(seat => seat.role === "player" && seat.team === team).length);
    const token = this.token();
    this.seats.set(id, { name, role, team: counts[1] < counts[0] ? 2 : 1, away: false, token });
    return token;
  }

  has(id: number) {
    return this.seats.has(id);
  }

  present(id: number) {
    return this.seats.get(id)?.away === false;
  }

  name(id: number) {
    return this.seats.get(id)?.name;
  }

  rejoin(id: unknown, token: unknown) {
    const seat = typeof id === "number" ? this.seats.get(id) : undefined;
    if (!seat?.away || !validToken(token) || !sameToken(seat.token, token)) return;
    seat.away = false;
    seat.token = this.token();
    return seat.token;
  }

  // Keep a departed seat while a game is running, otherwise forget it.
  leave(id: number, keep: boolean) {
    const seat = this.seats.get(id);
    if (!seat) return;
    if (keep) seat.away = true;
    else this.seats.delete(id);
  }

  forgetAway() {
    for (const [id, seat] of this.seats) if (seat.away) this.seats.delete(id);
  }

  hasAway() {
    return [...this.seats.values()].some(seat => seat.away);
  }

  setRole(id: number, role: Role) {
    const seat = this.seats.get(id);
    if (seat) seat.role = role;
  }

  setTeam(id: number, team: Team) {
    const seat = this.seats.get(id);
    if (seat) seat.team = team;
  }

  players() {
    return [...this.seats].filter(([, seat]) => !seat.away && seat.role === "player").map(([id]) => id);
  }

  watchers() {
    return [...this.seats].filter(([, seat]) => !seat.away && seat.role === "spectator").map(([id]) => id);
  }

  teams(): [number, Team][] {
    return [...this.seats].filter(([, seat]) => !seat.away && seat.role === "player").map(([id, seat]) => [id, seat.team]);
  }

  rows(): RosterRow[] {
    return [...this.seats].map(([id, { name, role, team, away }]) => [id, name, role, team, away]);
  }
}
