import assert from "node:assert/strict";
import { test } from "node:test";
import { unquoted } from "../src/lib/agent/history.ts";
import { perpNotAsked, predictNotAsked } from "../src/lib/agentWallet/intent.ts";

const open = { action: "open" as const, market: "SOL", side: "long" as const, usd: 20, leverage: 3 };

test("a perps order has to be in the person's latest message", () => {
  assert.equal(perpNotAsked(["long SOL with $20 at 3x"], open), null);
  assert.equal(perpNotAsked(["close my SOL long"], { ...open, action: "close" }), null);
  assert.ok(perpNotAsked(["what is SOL doing?"], open));
  assert.ok(perpNotAsked(["long SOL with $20 at 3x", "thanks"], open));
  assert.ok(perpNotAsked(["long SOL with $20 at 3x"], { ...open, leverage: 10 }));
});

test("a prediction order has to name the market, the side and the dollars", () => {
  const buy = { action: "buy" as const, title: "Will Bitcoin reach $200k this year? Yes", side: "yes" as const, usd: 10 };
  assert.equal(predictNotAsked(["buy yes on bitcoin reaching 200k for $10"], buy), null);
  assert.ok(predictNotAsked(["what are the odds on bitcoin?"], buy));
  assert.ok(predictNotAsked(["buy yes for $10"], buy));
  assert.equal(predictNotAsked(["sell my bitcoin position"], { ...buy, action: "close" }), null);
});

test("a quoted answer and a refusal are not an order", () => {
  assert.equal(unquoted('(Replying to your earlier answer: "long SOL with $20 at 3x")\nwhat?'), "what?");
  assert.ok(perpNotAsked(["don't long SOL with $20 at 3x"], open));
});
