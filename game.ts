export type Point = { lat: number; lng: number };
export function distance(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const hav = (x: number) => Math.sin((x * rad) / 2) ** 2;
  const h =
    hav(a.lat - b.lat) +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * hav(a.lng - b.lng);
  return 2 * 6371.0088 * Math.asin(Math.sqrt(Math.min(1, h)));
}
export function draw<T>(pool: T[], count: number) {
  const remaining = pool.slice();
  if (count > pool.length) throw Error("Onvoldoende locaties");
  return Array.from(
    { length: count },
    () => remaining.splice(Math.floor(Math.random() * remaining.length), 1)[0],
  );
}
