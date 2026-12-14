import assert from "node:assert/strict";
import { test } from "node:test";
import { perpNotAsked } from "../src/lib/agentWallet/intent.ts";

const open = { action: "open" as const, market: "SOL", side: "long" as const, usd: 20, leverage: 3 };

test("a perps order has to be in the person's latest message", () => {
  assert.equal(perpNotAsked(["long SOL with $20 at 3x"], open), null);
  assert.equal(perpNotAsked(["close my SOL long"], { ...open, action: "close" }), null);
  assert.ok(perpNotAsked(["what is SOL doing?"], open));
  assert.ok(perpNotAsked(["long SOL with $20 at 3x", "thanks"], open));
  assert.ok(perpNotAsked(["long SOL with $20 at 3x"], { ...open, leverage: 10 }));
});
