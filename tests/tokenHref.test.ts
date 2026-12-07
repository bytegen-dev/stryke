import assert from "node:assert/strict";
import { test } from "node:test";
import { tokenHref } from "../src/lib/tokens/href.ts";

test("a token's page names its chain unless it is on Solana", () => {
  assert.equal(tokenHref("So1abc"), "/token/So1abc");
  assert.equal(tokenHref("So1abc", "solana"), "/token/So1abc");
  assert.equal(tokenHref("0xabc", "bnb"), "/token/0xabc?chain=bnb");
});
