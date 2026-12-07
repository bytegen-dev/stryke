import { test } from "node:test";
import assert from "node:assert/strict";
import { holderRow, orderRows, tradesInUsd } from "../src/lib/tokens/floorHolders.ts";
import type { Receive, Trade } from "../src/lib/chain/types.ts";

const MINT = "Mint1111111111111111111111111111111111111111";
const NOW = { priceUsd: 0.004, marketCapUsd: 4_000_000 };
const holder = { owner: "Wallet11111111111111111111111111111111111", pct: 2.1, insider: false };
const buy = (tokens: number, amount: number, time: number): Trade => ({ side: "buy", mint: MINT, tokens, amount, time, signature: `b${time}` });
const sell = (tokens: number, amount: number, time: number): Trade => ({ side: "sell", mint: MINT, tokens, amount, time, signature: `s${time}` });

test("a holder's entry is what the tokens still held cost, against today's price", () => {
  // 1,000 tokens for $1 ($0.001 each); today one token is $0.004 and the market cap $4M, so it is up 300% and came in at $1M.
  const r = holderRow(holder, MINT, [buy(1000, 1, 100)], [], { priceUsd: 0.004, marketCapUsd: 4_000_000 });
  assert.equal(r.entry, "bought");
  assert.equal(r.entryPriceUsd, 0.001);
  assert.equal(r.entryMarketCapUsd, 1_000_000);
  assert.equal(r.gainPercent, 300);
  assert.equal(r.since, 100);
});

test("a sell uses the oldest tokens first, so what is left keeps the later, dearer cost", () => {
  const r = holderRow(holder, MINT, [buy(1000, 1, 100), buy(1000, 4, 200), sell(1000, 3, 300)], [], { priceUsd: 0.004, marketCapUsd: null });
  // The 1,000 left cost 0.004 each, the same as today: no gain.
  assert.equal(r.gainPercent, 0);
  assert.equal(r.since, 200);
});

test("tokens that arrived for nothing are 'received', with no entry", () => {
  const got: Receive[] = [{ mint: MINT, tokens: 500, time: 50, signature: "r1" }];
  const r = holderRow(holder, MINT, [], got, NOW);
  assert.equal(r.entry, "received");
  assert.equal(r.gainPercent, null);
});

test("a wallet with no buy found, or another token's trades only, is unknown", () => {
  const other: Trade = { ...buy(10, 1, 1), mint: "Other" };
  assert.equal(holderRow(holder, MINT, [], [], NOW).entry, "unknown");
  assert.equal(holderRow(holder, MINT, [other], [], NOW).entry, "unknown");
});

test("with no price in SOL the entry is known but the gain is not", () => {
  const r = holderRow(holder, MINT, [buy(1000, 1, 100)], [], { priceUsd: null, marketCapUsd: null });
  assert.equal(r.entry, "bought");
  assert.equal(r.gainPercent, null);
  assert.equal(r.entryMarketCapUsd, null);
});

test("rows run from the lowest entry (biggest gain) down, unknown last and biggest first", () => {
  const row = (owner: string, gainPercent: number | null, sharePercent: number) => ({ owner, gainPercent, sharePercent, entryPriceUsd: null, entryMarketCapUsd: null, worthUsd: null, investedUsd: null, soldUsd: null, profitUsd: null, profitPercent: null, insider: false, entry: gainPercent === null ? ("unknown" as const) : ("bought" as const), since: null });
  const order = orderRows([row("a", 10, 1), row("u1", null, 2), row("b", 900, 1), row("u2", null, 5), row("c", -20, 3)]).map((r) => r.owner);
  assert.deepEqual(order, ["b", "a", "c", "u2", "u1"]);
});

test("a buy paid in SOL is worth that SOL at SOL's price when it was made", () => {
  const [a, b] = tradesInUsd([buy(1000, 2, 100), buy(1000, 2, 200)], (time) => (time === 100 ? 100 : 200));
  assert.equal(a.amount, 200);
  assert.equal(b.amount, 400);
});

test("a buy paid in a stablecoin is its dollars, a stray bit of SOL beside it is not added, and a real SOL leg is", () => {
  const usd = (amount: number): Trade => ({ ...buy(1000, amount, 100), usd: 50 });
  assert.equal(tradesInUsd([usd(0.002)], () => 100)[0].amount, 50);
  assert.equal(tradesInUsd([usd(0.5)], () => 100)[0].amount, 100);
  assert.equal(tradesInUsd([usd(0)], () => null)[0].amount, 50);
});

test("a trade whose SOL price is not known is left out", () => {
  assert.equal(tradesInUsd([buy(1000, 2, 100)], () => null).length, 0);
});

test("what a holder made is what it holds plus what it sold, minus what it spent", () => {
  // Spent $1 and $4, sold 1,000 of the 2,000 for $3: 1,000 tokens left worth $4 at $0.004. Made 4 + 3 - 5 = $2, which is 40% of the $5 it spent.
  const r = holderRow(holder, MINT, [buy(1000, 1, 100), buy(1000, 4, 200), sell(1000, 3, 300)], [], NOW);
  assert.equal(r.investedUsd, 5);
  assert.equal(r.soldUsd, 3);
  assert.equal(r.worthUsd, 4);
  assert.equal(r.profitUsd, 2);
  assert.equal(r.profitPercent, 40);
});

test("a holder that only received tokens has a worth but nothing spent, sold or made", () => {
  const r = holderRow(holder, MINT, [], [{ mint: MINT, tokens: 500, time: 50, signature: "r1" }], NOW);
  assert.equal(r.worthUsd, 2);
  assert.equal(r.investedUsd, null);
  assert.equal(r.profitUsd, null);
});
