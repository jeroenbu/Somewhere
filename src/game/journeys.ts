import { atlasPrefix } from "../settings/keys.ts";
import { draw, type Difficulty } from "./game.ts";
import type { Place, WorldArea } from "./locations.ts";

export function focusPool(pool: WorldArea[], countries: string[], level: Difficulty) {
  const available = new Set(pool.filter(p => level === "mixed" ||
    p.kind === (level === "easy" ? "city" : "road")).map(p => p.country));
  const focus = new Set(countries.filter(country => available.has(country)).slice(0, 5));
  return focus.size ? pool.filter(p => focus.has(p.country)) : pool;
}

export function revisits(storage: Storage, random = Math.random) {
  const places = new Map<string, Place>();
  for (const key of Object.keys(storage)) {
    if (!key.startsWith(atlasPrefix)) continue;
    try {
      const row = JSON.parse(storage.getItem(key)!);
      if (!row?.individual || !row.actual || typeof row.title !== "string") continue;
      const { lat, lng } = row.actual;
      if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) continue;
      const country = row.world?.country;
      places.set(lat + "," + lng, {
        lat, lng, title: row.title, country: typeof country === "string" && /^[A-Z]{2}$/.test(country) ? country : "",
        clue: "Let op de wegmarkeringen en de omgeving.",
      });
    } catch { /* Leave unreadable atlas rows untouched. */ }
  }
  return draw([...places.values()], Math.min(7, places.size), random);
}
