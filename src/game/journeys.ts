import type { Difficulty } from "./game.ts";
import type { WorldArea } from "./locations.ts";

export function focusPool(pool: WorldArea[], countries: string[], level: Difficulty) {
  const available = new Set(pool.filter(p => level === "mixed" ||
    p.kind === (level === "easy" ? "city" : "road")).map(p => p.country));
  const focus = new Set(countries.filter(country => available.has(country)).slice(0, 5));
  return focus.size ? pool.filter(p => focus.has(p.country)) : pool;
}
