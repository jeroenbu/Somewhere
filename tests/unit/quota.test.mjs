import { test } from "node:test";
import assert from "node:assert/strict";
import { openQuota, dailyLimit } from "../../server/quota.mjs";

test("The last reservation succeeds and the next one is denied", () => {
  const quota = openQuota(":memory:");
  const now = new Date("2026-07-12T06:59:59Z");
  for (let i = 1; i <= dailyLimit; i++) {
    assert.equal(quota.check(false, now).remaining, dailyLimit - i + 1);
    assert.deepEqual(quota.check(true, now), {
      allowed: true,
      remaining: dailyLimit - i,
      limit: dailyLimit,
    });
  }
  assert.equal(quota.check(true, now).allowed, false);
  assert.equal(quota.check(false, now).remaining, 0);
  assert.equal(
    quota.check(true, new Date("2026-07-12T07:00:00Z")).remaining,
    dailyLimit - 1,
  );
  assert.equal(quota.check(true, now).allowed, false);
  quota.close();
});
test("Pacific midnight in winter", () => {
  const quota = openQuota(":memory:");
  quota.check(true, new Date("2026-12-29T07:59:59Z"));
  assert.equal(
    quota.check(false, new Date("2026-12-29T08:00:00Z")).remaining,
    dailyLimit,
  );
  quota.close();
});
