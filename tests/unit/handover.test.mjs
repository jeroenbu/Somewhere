import assert from "node:assert/strict";
import test from "node:test";
import { begin, finish, HandoverError, settle, withHandover } from "../../src/settings/handover.ts";
import { handoverKey } from "../../src/settings/keys.ts";

function memoryStorage(entries = {}) {
  const data = new Map(Object.entries(entries));
  return {
    getItem: key => data.has(key) ? data.get(key) : null,
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: key => { data.delete(key); },
  };
}

// Mirrors the IndexedDB store: raising is atomic and never lowers the counter.
function counter(value = null, { readFails = false, raiseFails = false } = {}) {
  const store = {
    value,
    async read() { if (readFails) throw Error("blocked"); return store.value; },
    async raise(atLeast) {
      if (raiseFails) throw Error("full");
      store.value = Math.max((store.value ?? 0) + 1, atLeast);
      return store.value;
    },
  };
  return store;
}

function events() {
  const listeners = new Set();
  const subscribe = changed => { listeners.add(changed); return () => listeners.delete(changed); };
  subscribe.emit = () => { for (const changed of [...listeners]) changed(); };
  subscribe.count = () => listeners.size;
  return subscribe;
}

const tick = () => new Promise(resolve => setImmediate(resolve));

test("Without a shared counter the handover is unknown and nobody waits", async () => {
  assert.equal(await settle(memoryStorage(), counter(null), events(), 10), "unknown");
  assert.equal(await settle(memoryStorage(), counter(null, { readFails: true }), events(), 10), "unknown");
});

test("A local copy that has caught up needs no wait", async () => {
  const storage = memoryStorage({ [handoverKey]: "4" });
  assert.equal(await settle(storage, counter(3), events(), 10), "current");
  assert.equal(await settle(storage, counter(4), events(), 10), "current");
});

test("The next holder waits until the previous holder's writes arrive", async () => {
  const storage = memoryStorage({ [handoverKey]: "2", rounds: "3" });
  const subscribe = events();
  let handover;
  const waiting = settle(storage, counter(3), subscribe, 1000).then(result => { handover = result; });
  await tick();
  // Unrelated storage events do not release the wait.
  subscribe.emit();
  await tick();
  assert.equal(handover, undefined);
  storage.setItem("rounds", "5");
  storage.setItem(handoverKey, "3");
  subscribe.emit();
  await waiting;
  assert.equal(handover, "current");
  assert.equal(storage.getItem("rounds"), "5");
  assert.equal(subscribe.count(), 0, "The listener is removed");
});

test("A late handover is aligned for the next attempt", async () => {
  const storage = memoryStorage();
  const subscribe = events();
  assert.equal(await settle(storage, counter(7), subscribe, 20), "late");
  assert.equal(storage.getItem(handoverKey), "7");
  assert.equal(subscribe.count(), 0);
  assert.equal(await settle(storage, counter(7), subscribe, 20), "current");
});

test("A writer raises the shared counter before writing and copies it afterwards", async () => {
  const storage = memoryStorage({ [handoverKey]: "5" });
  const store = counter(3);
  const count = await begin(storage, store);
  assert.equal(count, 6, "Above both the shared and the local counter");
  assert.equal(store.value, 6);
  assert.equal(storage.getItem(handoverKey), "5", "The local copy follows the writes");
  finish(storage, count);
  assert.equal(storage.getItem(handoverKey), "6");
  assert.equal(await begin(storage, store), 7);
});

test("Two writers never publish the same counter, even when a tab lags behind", async () => {
  const store = counter(5);
  const first = memoryStorage({ [handoverKey]: "5" });
  const second = memoryStorage({ [handoverKey]: "5" });
  const a = await begin(first, store);
  finish(first, a);
  // The second tab has not seen the first tab's copy yet.
  const b = await begin(second, store);
  assert.ok(b > a, "A reader that saw only the first copy still waits for the second writer");
  const reader = memoryStorage({ [handoverKey]: String(a) });
  assert.equal(await settle(reader, store, events(), 10), "late");
});

test("A writer that dies before finishing makes the next holder wait", async () => {
  const storage = memoryStorage({ [handoverKey]: "1" });
  const store = counter(1);
  await begin(storage, store);
  assert.equal(await settle(storage, store, events(), 20), "late");
  assert.equal(await settle(storage, store, events(), 20), "current");
});

test("A failing or stalled store never holds the lock", async () => {
  const storage = memoryStorage();
  assert.equal(await begin(storage, counter(2, { raiseFails: true })), null);
  finish(storage, null);
  assert.equal(storage.getItem(handoverKey), null, "Nothing is published without the shared counter");
  const stalled = { read: () => new Promise(() => {}), raise: () => new Promise(() => {}) };
  const started = Date.now();
  assert.equal(await settle(memoryStorage(), stalled, events(), 10), "unknown");
  assert.equal(await begin(memoryStorage(), stalled), null);
  assert.ok(Date.now() - started < 3000, "Both calls give up after about a second");
});

test("Full storage keeps the aligned counter in memory for this tab", async () => {
  const storage = memoryStorage();
  storage.setItem = () => { throw new DOMException("full", "QuotaExceededError"); };
  const store = counter(4);
  assert.equal(await settle(storage, store, events(), 10), "late");
  assert.equal(await settle(storage, store, events(), 10), "current");
});

function fakeLocks() {
  let queue = Promise.resolve();
  const names = [];
  return {
    names,
    request(name, task) {
      names.push(name);
      const run = queue.then(() => task({ name }));
      queue = run.catch(() => {});
      return run;
    },
  };
}

test("The lock wrapper copies the counter after a writing task, also when it fails", async () => {
  const storage = memoryStorage();
  const store = counter(null);
  const locks = fakeLocks();
  const options = { locks, storage, store, subscribe: events(), timeout: 10, writes: true };
  assert.equal(await withHandover(handover => {
    assert.equal(handover, "unknown");
    assert.equal(store.value, 1, "Raised before the task writes");
    assert.equal(storage.getItem(handoverKey), null);
    return "done";
  }, options), "done");
  assert.equal(storage.getItem(handoverKey), "1");
  await assert.rejects(withHandover(() => { throw new RangeError("partial"); }, options), RangeError);
  assert.equal(storage.getItem(handoverKey), "2");
  assert.equal(await withHandover(handover => handover, { ...options, writes: false }), "current");
  assert.equal(store.value, 2, "Reading tasks leave the counter alone");
  assert.ok(locks.names.every(name => name === "somewhere.import.recovery.v1"));
});

test("The lock wrapper refuses a late handover unless the task accepts it", async () => {
  let ran = false;
  const options = { locks: fakeLocks(), subscribe: events(), timeout: 10 };
  await assert.rejects(withHandover(() => { ran = true; }, { ...options, storage: memoryStorage(), store: counter(3) }),
    HandoverError);
  assert.equal(ran, false);
  assert.equal(await withHandover(handover => handover,
    { ...options, storage: memoryStorage(), store: counter(3), late: true }), "late");
});

test("Without Web Locks the task runs directly", async () => {
  assert.equal(await withHandover(handover => handover,
    { locks: undefined, storage: memoryStorage(), store: counter(9) }), "unknown");
});
