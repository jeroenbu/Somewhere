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
