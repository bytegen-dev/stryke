import assert from "node:assert/strict";
import { test } from "node:test";
import { trackedSet, watchHolders } from "../src/lib/watch/holderWatch.ts";

const top = [{ account: "a1", owner: "o1", amount: 5_000n }, { account: "a2", owner: "o2", amount: 3_000n }];

test("a top holder that drops by a quarter is reported once, then re-based", () => {
  const state = trackedSet(top, 100_000n, 1000);
  assert.deepEqual(Object.keys(state.tracked).sort(), ["a1", "a2"]);
  const calm = watchHolders(state, { a1: 4_900n, a2: 3_000n });
  assert.equal(calm.drops.length, 0);
  const sold = watchHolders(calm.state, { a1: 1_000n, a2: 3_000n });
  assert.equal(sold.drops.length, 1);
  assert.equal(sold.drops[0].owner, "o1");
  assert.equal(watchHolders(sold.state, { a1: 1_000n, a2: 3_000n }).drops.length, 0);
});

test("a closed account counts as a full sale", () => {
  const state = trackedSet(top, 100_000n, 1000);
  assert.equal(watchHolders(state, { a1: 5_000n, a2: 0n }).drops.length, 1);
});
