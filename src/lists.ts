export type List = { id: string; name: string; keys: string[] };
export const listStorage = "somewhere.areas.v1";

// Keep unrecognised records when writing other lists. A retired area code is
// still a valid saved key and may become available in a later catalogue.
export function readLists(raw: string | null) {
  const rows: unknown[] = JSON.parse(raw ?? "[]");
  if (!Array.isArray(rows)) throw Error("Invalid area list storage");
  const ids = new Map<string, number>();
  for (const row of rows) {
    if (row && typeof row === "object" && "id" in row && typeof row.id === "string")
      ids.set(row.id, (ids.get(row.id) ?? 0) + 1);
  }
  const lists = rows.filter((row): row is List => {
    const list = row as Partial<List> | null;
    return typeof list?.id === "string" && !!list.id && list.id !== "draft" && ids.get(list.id) === 1
      && typeof list.name === "string" && !!list.name.trim() && Array.isArray(list.keys)
      && list.keys.length > 0 && list.keys.every(key => typeof key === "string" && !!key);
  });
  return { rows, lists };
}

export function updateLists(latest: ReturnType<typeof readLists>, original?: List, replacement?: List) {
  const current = latest.lists.find(row => row.id === original?.id);
  if (original && JSON.stringify(current) !== JSON.stringify(original)) return "conflict";
  if (replacement && latest.lists.some(row => row !== current &&
    row.name.toLowerCase() === replacement.name.toLowerCase())) return "duplicate";
  const rows = latest.rows.filter(row => row !== current);
  if (replacement) rows.push({ ...current, ...replacement });
  return rows;
}

// Parent regions carry one catalogue name. Translate those with common exonyms:
// catalogue or local name, then Dutch, English, German and French.
export const parentNames: Record<string, string[]> = {
  Toscana: ["Toscana", "Toscane", "Tuscany", "Toskana", "Toscane"],
  Bretagne: ["Bretagne", "Bretagne", "Brittany", "Bretagne", "Bretagne"],
  Flemish: ["Flemish", "Vlaanderen", "Flanders", "Flandern", "Flandre"],
  "Capital Region": ["Capital Region", "Brussels Hoofdstedelijk Gewest", "Brussels-Capital Region", "Region Brüssel-Hauptstadt", "Région de Bruxelles-Capitale"],
  Sicily: ["Sicilia", "Sicilië", "Sicily", "Sizilien", "Sicile"],
  Apulia: ["Puglia", "Apulië", "Apulia", "Apulien", "Pouilles"],
  Walloon: ["Walloon", "Wallonië", "Wallonia", "Wallonien", "Wallonie"],
};

export const normalize = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function searchIndex(title: string, context: string, country: string, alias?: string, names?: string[]) {
  return {
    index: normalize([title, context, alias, ...(names ?? []), country].join(" ")),
    exact: [title, ...(names ?? [])].filter(Boolean).map(normalize),
  };
}

export function searchLists(options: ReadonlyMap<string, ReturnType<typeof searchIndex>>, chosen: Set<string>, text: string) {
  const query = normalize(text);
  if (!query) return;
  const limit = 12;
  const hits: { key: string; exact: boolean; offset: number }[] = [];
  for (const [key, row] of options) {
    const offset = row.index.indexOf(query);
    if (offset < 0 || chosen.has(key)) continue;
    // Exact translated names rank first, then earlier substring matches.
    // Insert after ties so catalogue order remains stable.
    const exact = row.exact.includes(query);
    let position = hits.length;
    while (position) {
      const before = hits[position - 1];
      if (exact === before.exact ? offset >= before.offset : before.exact) break;
      position--;
    }
    if (position === limit) continue;
    if (hits.length === limit) hits.pop();
    hits.splice(position, 0, { key, exact, offset });
  }
  return hits.map(hit => hit.key);
}
