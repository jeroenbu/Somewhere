import { DatabaseSync } from "node:sqlite";

export const dailyLimit = 100;
const date = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Los_Angeles",
});

export function openQuota(path) {
  const db = new DatabaseSync(path);
  db.exec(`
    CREATE TABLE IF NOT EXISTS usage (
      day TEXT PRIMARY KEY, used INTEGER NOT NULL CHECK(used >= 0)
    ) STRICT
  `);
  const read = db.prepare("SELECT used FROM usage WHERE day = ?");
  // Eén atomaire reservering, ook als meerdere vensters tegelijk starten.
  const reserve = db.prepare(`
    INSERT INTO usage(day, used) VALUES (?, 1)
    ON CONFLICT(day) DO UPDATE SET used = used + 1 WHERE used < ?
    RETURNING used
  `);
  return {
    check(take, now = new Date()) {
      const day = date.format(now);
      const row = take ? reserve.get(day, dailyLimit) : read.get(day);
      const used = row?.used ?? (take ? dailyLimit : 0);
      return {
        allowed: take ? !!row : used < dailyLimit,
        remaining: dailyLimit - used,
        limit: dailyLimit,
      };
    },
    close: () => db.close(),
  };
}
