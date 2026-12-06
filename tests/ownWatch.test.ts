import assert from "node:assert/strict";
import { test } from "node:test";
import { createMemoryWatchStore } from "../src/lib/watch/store.ts";
import { watchStrykeWallet } from "../src/lib/watch/own.ts";

const WALLET = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";

test("a new login's Stryke wallet is watched, named Stryke wallet, on Solana", async () => {
  const watches = createMemoryWatchStore();
  assert.equal(await watchStrykeWallet(watches, "acc1", WALLET), true);
  const list = await watches.list("acc1");
  assert.equal(list.length, 1);
  assert.equal(list[0].wallet, WALLET);
  assert.equal(list[0].chain, "solana");
  assert.equal(list[0].name, "Stryke wallet");
});

test("watching it twice does not add it twice, and does not throw", async () => {
  const watches = createMemoryWatchStore();
  assert.equal(await watchStrykeWallet(watches, "acc1", WALLET), true);
  assert.equal(await watchStrykeWallet(watches, "acc1", WALLET), false);
  assert.equal((await watches.list("acc1")).length, 1);
});
