import assert from "node:assert/strict";
import { test } from "node:test";
import { accountKey, CHOOSABLE, DEFAULT_PROVIDER, parseProvider, providerReady } from "../src/lib/perps/providers.ts";

test("Jupiter is the default, and Strike Finance can be chosen", () => {
  assert.equal(DEFAULT_PROVIDER, "jupiter");
  assert.deepEqual(CHOOSABLE, ["jupiter", "strike", "hyperliquid", "phoenix"]);
  assert.equal(parseProvider("phoenix"), "phoenix");
  assert.equal(providerReady("strike"), true);
  assert.equal(parseProvider("strike"), "strike");
  assert.equal(parseProvider("hyperliquid"), "hyperliquid");
  assert.equal(parseProvider("nope"), null);
  assert.equal(parseProvider(undefined), null);
});

test("each provider keeps its own account: no key is shared", () => {
  const keys = [accountKey("a1", "jupiter", "W1"), accountKey("a1", "hyperliquid", "W1"), accountKey("a1", "jupiter", "W2"), accountKey("a2", "jupiter", "W1")];
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(accountKey("a1", "hyperliquid", "0xAB"), "a1:0xab");
});
