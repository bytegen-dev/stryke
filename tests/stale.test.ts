import assert from "node:assert/strict";
import { test } from "node:test";
import { anyStale, STALE_AFTER_SECONDS } from "../src/lib/watch/stale.ts";

const NOW = 1_800_000_000;

test("opening the app syncs when a wallet that has been read is older than a minute and a half", () => {
  assert.equal(anyStale([{ checkedAt: NOW - 4 * 3600 }], NOW), true);
  assert.equal(anyStale([{ checkedAt: NOW - STALE_AFTER_SECONDS - 1 }], NOW), true);
  assert.equal(anyStale([{ checkedAt: NOW - STALE_AFTER_SECONDS }], NOW), false);
  assert.equal(anyStale([{ checkedAt: NOW - 10 }], NOW), false);
});

test("one old wallet among fresh ones is enough, and nothing is synced for no wallets or for one never read", () => {
  assert.equal(anyStale([{ checkedAt: NOW - 5 }, { checkedAt: NOW - 3600 }], NOW), true);
  assert.equal(anyStale([], NOW), false);
  // A first read is the Wallets screen's job (it can take a minute, and says so).
  assert.equal(anyStale([{ checkedAt: null }], NOW), false);
  assert.equal(anyStale([{ checkedAt: null }, { checkedAt: NOW - 3600 }], NOW), true);
});
