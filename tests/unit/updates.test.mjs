import assert from "node:assert/strict";
import test from "node:test";
import { parseCounts, watchUpdates } from "../../server/updates.mjs";

test("Ahead and behind counts are read from git rev-list", () => {
  assert.deepEqual(parseCounts("2\t5\n"), { ahead: 2, behind: 5 });
  assert.deepEqual(parseCounts("0 0"), { ahead: 0, behind: 0 });
  assert.equal(parseCounts(""), null);
  assert.equal(parseCounts("fatal: bad revision"), null);
  assert.equal(parseCounts("1\t-2"), null);
});

function fakeGit({ counts = "0\t3", fetchFails = false, revListFails = false } = {}) {
  const calls = [];
  const git = async args => {
    calls.push(args[0]);
    if (args[0] === "fetch" && fetchFails) throw new Error("offline");
    if (args[0] === "rev-list" && revListFails) throw new Error("no origin/main");
    return args[0] === "rev-list" ? counts : "";
  };
  return { git, calls };
}

test("The check fetches main and reports missing commits", async () => {
  const { git, calls } = fakeGit();
  const updates = watchUpdates({ git });
  assert.deepEqual(await updates.status(), { ahead: 0, behind: 3 });
  assert.deepEqual(calls, ["fetch", "rev-list"]);
});

test("The check runs at most once per interval and shares a running check", async () => {
  let time = 0;
  const { git, calls } = fakeGit();
  const updates = watchUpdates({ git, interval: 1000, now: () => time });
  await Promise.all([updates.status(), updates.status()]);
  time = 999;
  await updates.status();
  assert.equal(calls.length, 2);
  time = 1000;
  await updates.status();
  assert.equal(calls.length, 4);
});

test("Offline, the last fetched main is still compared", async () => {
  const { git } = fakeGit({ fetchFails: true, counts: "1\t2" });
  assert.deepEqual(await watchUpdates({ git }).status(), { ahead: 1, behind: 2 });
});

test("Without a git checkout or origin/main there is no status", async () => {
  const { git } = fakeGit({ fetchFails: true, revListFails: true });
  assert.equal(await watchUpdates({ git }).status(), null);
});
