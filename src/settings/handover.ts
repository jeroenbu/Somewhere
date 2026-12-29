import { handoverKey, recoveryKey } from "./keys.ts";

// Chromium hands over a Web Lock and propagates localStorage between tabs on
// separate channels, so the next holder can see the lock before the previous
// holder's writes. A holder that may change storage therefore raises a shared
// counter in IndexedDB before writing, and copies it into localStorage after
// its last write. The next holder reads the shared counter, which IndexedDB
// keeps consistent across tabs, and waits until its own localStorage copy has
// caught up. Writes from one tab arrive in order, so it then sees all of them.
// A holder that dies mid-write never copies the counter: the next one waits
// until whatever it sent has arrived, then continues or asks to try again.

export interface CounterStore {
  read(): Promise<number | null>;
  /** Atomically sets the counter to max(current + 1, atLeast) and returns it. */
  raise(atLeast: number): Promise<number>;
}

/** current: all earlier transfers are visible. unknown: no shared counter to compare.
 * late: the last transfer did not arrive in time; its writer has gone. */
export type Handover = "current" | "unknown" | "late";

type Subscribe = (changed: () => void) => () => void;

/** Another tab's last transfer has not reached this tab yet. Try again shortly. */
export class HandoverError extends Error {}

export const handoverWait = 3000;
const storeWait = 1000;

// Counters this tab aligned but could not store, for example with full storage.
const aligned = new WeakMap<Storage, number>();

function localCount(storage: Storage): number {
  const value = Number(storage.getItem(handoverKey));
  return Math.max(Number.isSafeInteger(value) && value > 0 ? value : 0, aligned.get(storage) ?? 0);
}

function remember(storage: Storage, count: number) {
  aligned.set(storage, Math.max(aligned.get(storage) ?? 0, count));
  try { storage.setItem(handoverKey, String(count)); } catch { /* Kept in memory for this tab. */ }
}

// Never hold the lock on a stalled database.
function bounded<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Error("IndexedDB did not answer")), storeWait);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

function storageEvents(changed: () => void) {
  const listener = (event: StorageEvent) => {
    if (event.storageArea === localStorage && (event.key === handoverKey || event.key === null)) changed();
  };
  window.addEventListener("storage", listener);
  return () => window.removeEventListener("storage", listener);
}

// Waits until this tab sees the last transfer. When it is late, the local copy
// is aligned, so a counter that was lost (for example, by clearing only
// localStorage) cannot block later attempts.
export async function settle(storage: Storage, store: CounterStore, subscribe: Subscribe = storageEvents,
  timeout = handoverWait): Promise<Handover> {
  let expected: number | null;
  try { expected = await bounded(store.read()); } catch { return "unknown"; }
  if (expected === null) return "unknown";
  if (localCount(storage) >= expected) return "current";
  const target = expected;
  const caughtUp = await new Promise<boolean>(resolve => {
    const stop = subscribe(() => { if (localCount(storage) >= target) done(true); });
    const timer = setTimeout(() => done(false), timeout);
    function done(result: boolean) {
      clearTimeout(timer);
      stop();
      resolve(result);
    }
    // The update may have arrived between reading the store and subscribing.
    if (localCount(storage) >= target) done(true);
  });
  if (caughtUp) return "current";
  remember(storage, target);
  return "late";
}

// Before the first write: raise the shared counter. Returns the value to copy
// into localStorage afterwards, or null when the store did not answer. Then
// later holders fall back to not waiting; a raise that commits late only makes
// the next holder wait once, because the counter never decreases.
export async function begin(storage: Storage, store: CounterStore): Promise<number | null> {
  try { return await bounded(store.raise(localCount(storage) + 1)); } catch { return null; }
}

// After the last write, also when the task failed halfway.
export function finish(storage: Storage, count: number | null) {
  if (count !== null) remember(storage, count);
}

export interface HandoverOptions {
  writes?: boolean;
  /** Run the task even when the last transfer arrived late, as recovery does. */
  late?: boolean;
  locks?: LockManager;
  storage?: Storage;
  store?: CounterStore;
  subscribe?: Subscribe;
  timeout?: number;
}

// Runs a backup task under the cross-tab lock. Pass `writes` when the task may change storage.
export async function withHandover<T>(task: (handover: Handover) => T | Promise<T>,
  options: HandoverOptions = {}): Promise<T> {
  const locks = "locks" in options ? options.locks : navigator.locks;
  if (!locks) return task("unknown");
  const storage = options.storage ?? localStorage;
  const store = options.store ?? indexedCounter;
  return locks.request(recoveryKey, async () => {
    const handover = await settle(storage, store, options.subscribe, options.timeout);
    if (handover === "late" && !options.late) throw new HandoverError();
    const count = options.writes ? await begin(storage, store) : null;
    try {
      return await task(handover);
    } finally {
      finish(storage, count);
    }
  });
}

const database = "somewhere-backup";
const table = "handover";

function request<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(database, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(table);
    open.onerror = () => reject(open.error);
    open.onblocked = () => reject(Error("IndexedDB blocked"));
    open.onsuccess = () => {
      const db = open.result;
      try {
        const transaction = db.transaction(table, mode);
        const pending = run(transaction.objectStore(table));
        transaction.oncomplete = () => { db.close(); resolve(pending?.result); };
        transaction.onerror = transaction.onabort = () => { db.close(); reject(transaction.error); };
      } catch (error) {
        db.close();
        reject(error);
      }
    };
  });
}

export const indexedCounter: CounterStore = {
  async read() {
    if (typeof indexedDB === "undefined") return null;
    const value = await request("readonly", store => store.get("count"));
    return typeof value === "number" ? value : null;
  },
  async raise(atLeast) {
    if (typeof indexedDB === "undefined") throw Error("No IndexedDB");
    let next = atLeast;
    await request("readwrite", store => {
      const current = store.get("count");
      current.onsuccess = () => {
        next = Math.max(typeof current.result === "number" ? current.result + 1 : 1, atLeast);
        store.put(next, "count");
      };
    });
    return next;
  },
};
