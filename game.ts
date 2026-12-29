export const earthRadius = 6371.0088;
export type Point = { lat: number; lng: number };
export function distance(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const hav = (x: number) => Math.sin((x * rad) / 2) ** 2;
  const h =
    hav(a.lat - b.lat) +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * hav(a.lng - b.lng);
  return 2 * earthRadius * Math.asin(Math.sqrt(Math.min(1, h)));
}
export function draw<T>(pool: T[], count: number) {
  const remaining = pool.slice();
  if (count > pool.length) throw Error("Onvoldoende locaties");
  return Array.from(
    { length: count },
    () => remaining.splice(Math.floor(Math.random() * remaining.length), 1)[0],
  );
}
export function dailyIndex(count: number, now = new Date()) {
  if (!Number.isInteger(count) || count < 1) throw RangeError("Lege of ongeldige selectie");
  const day = Math.floor(now.getTime() / 86_400_000);
  return ((day % count) + count) % count;
}

export function withinRadius(guess: Point, actual: Point, radius: number) {
  return distance(guess, actual) <= radius;
}
export function yearDifference(a: number, b: number) {
  return Math.abs(a - b);
}

export function chronological<T extends { year: number }>(items: T[]) {
  return items.toSorted((a, b) => a.year - b.year);
}

export type Answer = { pin?: Point; year?: number };
export type Score = { km?: number; years?: number };

export function validAnswer(answer: Answer, where: boolean, when: boolean) {
  const pin = answer?.pin;
  return !!answer && (where
    ? !!pin && Number.isFinite(pin.lat) && Number.isFinite(pin.lng)
      && Math.abs(pin.lat) <= 90 && Math.abs(pin.lng) <= 180
    : pin === undefined)
    && (when
      ? Number.isInteger(answer.year) && answer.year! >= 1800 && answer.year! <= new Date().getFullYear()
      : answer.year === undefined);
}

export function scoreAnswer(answer: Answer, actual: Point, year?: number): Score {
  return {
    km: answer.pin && distance(answer.pin, actual),
    years: year !== undefined && answer.year !== undefined
      ? yearDifference(year, answer.year) : undefined,
  };
}

export function addScore(total: Score, round: Score): Score {
  return {
    km: round.km === undefined ? total.km : (total.km ?? 0) + round.km,
    years: round.years === undefined ? total.years : (total.years ?? 0) + round.years,
  };
}

// The host keeps individual answers private until the last player submits.
export class Ballot {
  proposals = new Map<number, Answer>();
  votes = new Map<number, Answer>();
  selected?: number;
  revision = 0;

  propose(id: number, answer: Answer) {
    this.proposals.set(id, answer);
    this.select(id);
  }

  select(id: number) {
    if (!this.proposals.has(id)) return;
    this.selected = id;
    this.votes.clear();
    this.revision++;
  }

  confirm(id: number, revision: number) {
    const chosen = this.proposals.get(this.selected!);
    if (chosen && revision === this.revision) this.votes.set(id, chosen);
  }

  leave(id: number) {
    this.proposals.delete(id);
    this.votes.delete(id);
    if (this.selected === id) {
      this.selected = undefined;
      this.votes.clear();
      this.revision++;
    }
  }
}
