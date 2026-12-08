import assert from "node:assert/strict";
import { test } from "node:test";
import { accountKey, CHOOSABLE, DEFAULT_PROVIDER, parseProvider, providerReady } from "../src/lib/perps/providers.ts";

test("Jupiter is the default, and Strike Finance is listed but cannot be chosen", () => {
  assert.equal(DEFAULT_PROVIDER, "jupiter");
  assert.deepEqual(CHOOSABLE, ["jupiter", "hyperliquid", "phoenix"]);
  assert.equal(parseProvider("phoenix"), "phoenix");
  assert.equal(providerReady("strike"), false);
  assert.equal(parseProvider("strike"), null);
  assert.equal(parseProvider("hyperliquid"), "hyperliquid");
  assert.equal(parseProvider("nope"), null);
  assert.equal(parseProvider(undefined), null);
});

test("each provider keeps its own account: no key is shared", () => {
  const keys = [accountKey("a1", "jupiter", "W1"), accountKey("a1", "hyperliquid", "W1"), accountKey("a1", "jupiter", "W2"), accountKey("a2", "jupiter", "W1")];
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(accountKey("a1", "hyperliquid", "0xAB"), "a1:0xab");
});
