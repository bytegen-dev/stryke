import assert from "node:assert/strict";
import test from "node:test";
import { cleanStrikeProposal, readStrikeProposal, type StrikeState } from "../src/lib/agent/strikeProposal.ts";

const state = (over: Partial<StrikeState> = {}): StrikeState => ({ ready: true, markets: new Map([["BTC-USD", { price: 50_000, maxLeverage: 100 }]]), positions: [{ symbol: "BTC-USD", size: -0.1 }], cap: 500, ...over });

test("an open order is checked against the market, the leverage and the cap", () => {
  const ok = cleanStrikeProposal({ action: "open", market: "btc", side: "long", size_usd: 200, leverage: 10 }, "testnet", state());
  assert.deepEqual(ok, { ok: true, proposal: { kind: "strike", net: "testnet", action: "open", symbol: "BTC-USD", side: "long", sizeUsd: 200, leverage: 10 } });
  assert.equal(cleanStrikeProposal({ action: "open", market: "BTC", side: "long", size_usd: 900, leverage: 10 }, "testnet", state()).ok, false);
  assert.equal(cleanStrikeProposal({ action: "open", market: "BTC", side: "long", size_usd: 100, leverage: 500 }, "testnet", state()).ok, false);
  assert.equal(cleanStrikeProposal({ action: "open", market: "NOPE", side: "long", size_usd: 100, leverage: 5 }, "testnet", state()).ok, false);
});

test("nothing is suggested without a connected account, and a close needs an open position on its side", () => {
  assert.equal(cleanStrikeProposal({ action: "open", market: "BTC", side: "long", size_usd: 100, leverage: 5 }, "mainnet", state({ ready: false })).ok, false);
  const close = cleanStrikeProposal({ action: "close", market: "BTC", close_percent: 50 }, "mainnet", state());
  assert.deepEqual(close.ok && close.proposal, { kind: "strike", net: "mainnet", action: "close", symbol: "BTC-USD", side: "short", fraction: 0.5 });
  assert.equal(cleanStrikeProposal({ action: "close", market: "BTC" }, "mainnet", state({ positions: [] })).ok, false);
});

test("a stored proposal is read back only when it is whole", () => {
  const p = { kind: "strike", net: "testnet", action: "open", symbol: "BTC-USD", side: "long", sizeUsd: 100, leverage: 5 };
  assert.deepEqual(readStrikeProposal(p), p);
  assert.equal(readStrikeProposal({ ...p, symbol: "btc; drop" }), null);
  assert.equal(readStrikeProposal({ ...p, leverage: 0 }), null);
});
