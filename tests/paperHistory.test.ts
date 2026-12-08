import assert from "node:assert/strict";
import { test } from "node:test";
import { getAddressDecoder } from "@solana/kit";
import { closedPaperTrades, closedPerps, decodeEvents, openPaperTrades, type PaperTrade, type PerpClose } from "../src/lib/paper/history.ts";
import { marketBytes, tokenKey } from "../src/lib/paper/book.ts";
import { decodeBase58 } from "../src/lib/base58.ts";

const key = (n: number) => new Uint8Array(32).fill(n);
const addr = (n: number) => getAddressDecoder().decode(key(n));
const line = (b: Uint8Array) => `Program data: ${btoa(String.fromCharCode(...b))}`;

/** A SpotTrade event as the program logs it: the eight-byte name, then the fields in order. */
function spotEvent(o: { trader: number; token: Uint8Array; side: number; amount: bigint; price: bigint; decimals: number; usd: bigint; pnl: bigint; n: bigint }, name = [247, 150, 213, 149, 229, 24, 169, 164]): string {
  const b = new Uint8Array(114);
  const v = new DataView(b.buffer);
  b.set(name, 0);
  b.set(key(o.trader), 8);
  b.set(o.token, 40);
  b[72] = o.side;
  v.setBigUint64(73, o.amount, true);
  v.setBigUint64(81, o.price, true);
  b[89] = o.decimals;
  v.setBigUint64(90, o.usd, true);
  v.setBigInt64(98, o.pnl, true);
  v.setBigUint64(106, o.n, true);
  return line(b);
}

/** A PerpClosed event as the program logs it. */
function closedEvent(o: { trader: number; market: string; side: number; size: bigint; entry: bigint; exit: bigint; leverage: number; marginIn: bigint; pnl: bigint; fees: bigint; funding: bigint; openedAt: bigint; reason: number }): string {
  const b = new Uint8Array(139);
  const v = new DataView(b.buffer);
  b.set([25, 220, 209, 211, 186, 187, 1, 4], 0);
  b.set(key(o.trader), 8);
  b.set(marketBytes(o.market), 40);
  b[72] = o.side;
  v.setBigUint64(73, o.size, true);
  v.setBigUint64(81, o.entry, true);
  v.setBigUint64(89, o.exit, true);
  b[97] = o.leverage;
  v.setBigUint64(98, o.marginIn, true);
  v.setBigInt64(106, o.pnl, true);
  v.setBigUint64(114, o.fees, true);
  v.setBigInt64(122, o.funding, true);
  v.setBigInt64(130, o.openedAt, true);
  b[138] = o.reason;
  return line(b);
}

const resetEvent = (trader: number) => {
  const b = new Uint8Array(44);
  b.set([18, 249, 236, 91, 37, 25, 74, 97], 0);
  b.set(key(trader), 8);
  b[40] = 1;
  return line(b);
};

const sell = { trader: 1, token: key(2), side: 1, amount: 5_000_000n, price: 2_000_000_000_000n, decimals: 6, usd: 10_000_000n, pnl: -1_500_000n, n: 7n };

test("a spot trade is read back from the program's log line, with a loss as a negative number", () => {
  const [e] = decodeEvents(["Program 1111 invoke [1]", spotEvent(sell), "Program 1111 success"]);
  assert.equal(e.kind, "trade");
  if (e.kind !== "trade") return;
  const t = e.trade;
  assert.deepEqual([t.side, t.mint, t.chain, t.amount, t.price, t.decimals, t.usd, t.pnl, t.tradeNumber], ["sell", addr(2), "solana", 5_000_000n, 2_000_000_000_000n, 6, 10_000_000n, -1_500_000n, 7n]);
  const buy = decodeEvents([spotEvent({ ...sell, side: 0, pnl: 0n })])[0];
  assert.equal(buy.kind === "trade" && buy.trade.side, "buy");
});

test("a token on another chain reads back as its chain and address", () => {
  const evm = decodeBase58(tokenKey("base", "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"))!;
  const [e] = decodeEvents([spotEvent({ ...sell, token: evm })]);
  assert.ok(e.kind === "trade");
  if (e.kind === "trade") assert.deepEqual([e.trade.chain, e.trade.mint], ["base", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"]);
});

test("a perp close and a reset are read back", () => {
  const events = decodeEvents([closedEvent({ trader: 1, market: "xyz:TSLA", side: 1, size: 150_000_000n, entry: 400_000_000_000_000n, exit: 380_000_000_000_000n, leverage: 5, marginIn: 120_000_000n, pnl: 29_000_000n, fees: 500_000n, funding: -250_000n, openedAt: 1_700_000_000n, reason: 1 }), resetEvent(1)]);
  assert.deepEqual(events.map((e) => e.kind), ["close", "reset"]);
  const c = events[0].kind === "close" ? events[0].close : null;
  assert.ok(c);
  assert.deepEqual([c.market, c.side, c.size, c.entryPx, c.exitPx, c.leverage, c.marginIn, c.pnl, c.fees, c.funding, c.openedAt, c.reason], ["xyz:TSLA", "short", 150_000_000n, 400_000_000_000_000n, 380_000_000_000_000n, 5, 120_000_000n, 29_000_000n, 500_000n, -250_000n, 1_700_000_000, "stop"]);
});

test("only the wallet's own events are read, and lines that are not events are ignored", () => {
  assert.equal(decodeEvents([spotEvent(sell)], addr(1)).length, 1);
  assert.equal(decodeEvents([spotEvent(sell)], addr(9)).length, 0);
  assert.equal(decodeEvents([spotEvent(sell, [1, 2, 3, 4, 5, 6, 7, 8])]).length, 0); // another event
  assert.equal(decodeEvents(["Program data: AAAA", "Program data: not base64!!", "Program log: hi"]).length, 0);
  assert.equal(decodeEvents([spotEvent(sell).slice(0, 60)]).length, 0); // cut short
});

const trade = (n: number, side: "buy" | "sell", amount: bigint, usd: bigint, mint = "MintA", time = 100 + n): PaperTrade => ({ signature: `sig${n}`, time, order: n * 100, side, mint, chain: "solana", amount, decimals: 6, price: 1n, usd, pnl: 0n, tradeNumber: BigInt(n) });

test("a demo trade runs from the buy that opens a holding to the sell that closes it, however many buys and sells are between", () => {
  const [t] = closedPaperTrades([trade(0, "buy", 1000n, 2_000_000n), trade(1, "buy", 1000n, 3_000_000n), trade(2, "sell", 500n, 1_000_000n), trade(3, "sell", 1500n, 6_000_000n)]);
  assert.deepEqual([t.invested, t.received, t.result, t.buys, t.sells, t.openedAt, t.closedAt], [5_000_000n, 7_000_000n, 2_000_000n, 2, 2, 100, 103]);
  assert.ok(Math.abs((t.pct ?? NaN) - 40) < 1e-9);
  // The tokens bought and sold, whose averages are the trade's entry and exit.
  assert.deepEqual([t.bought, t.sold], [2000n, 2000n]);
});

test("a trade still open reports what it has put in and taken out so far, and a finished one is no longer open", () => {
  const [open] = openPaperTrades([trade(0, "buy", 1000n, 2_000_000n), trade(1, "buy", 1000n, 3_000_000n), trade(2, "sell", 500n, 1_000_000n)]);
  assert.deepEqual([open.invested, open.received, open.bought, open.sold], [5_000_000n, 1_000_000n, 2000n, 500n]);
  assert.deepEqual(openPaperTrades([trade(0, "buy", 10n, 5n), trade(1, "sell", 10n, 6n)]), []);
  assert.deepEqual(openPaperTrades([trade(0, "buy", 10n, 5n)], [50]), []); // a reset forgets it
});

test("a holding still open is not a finished trade, a coin traded twice is two, a sell without its buy is left out, and a reset forgets what was open", () => {
  assert.deepEqual(closedPaperTrades([trade(0, "buy", 1000n, 1n), trade(1, "sell", 400n, 1n)]), []);
  const two = closedPaperTrades([trade(0, "buy", 10n, 5n), trade(1, "sell", 10n, 6n), trade(2, "buy", 10n, 5n), trade(3, "sell", 10n, 4n), trade(4, "buy", 7n, 1n, "MintB")]);
  assert.deepEqual(two.map((t) => [t.signature, t.result]), [["sig3", -1n], ["sig1", 1n]]); // newest first
  assert.deepEqual(closedPaperTrades([trade(5, "sell", 10n, 6n)]), []);
  // Bought, reset, then the same token bought and sold again: one trade, from after the reset.
  const after = closedPaperTrades([trade(0, "buy", 10n, 5n), trade(2, "buy", 10n, 7n), trade(3, "sell", 10n, 8n)], [150]);
  assert.deepEqual(after.map((t) => [t.invested, t.received]), [[7n, 8n]]);
});

test("perp closes become the finished trades the perps screens show, newest first and in plain numbers", () => {
  const close = (order: number, pnl: bigint): PerpClose => ({ signature: `s${order}`, time: 1_700_000_100 + order, order, market: "xyz:TSLA", side: "long", size: 150_000_000n, entryPx: 400_000_000_000_000n, exitPx: 420_000_000_000_000n, leverage: 5, marginIn: 120_000_000n, pnl, fees: 500_000n, funding: 0n, openedAt: 1_700_000_000, reason: "trim" });
  const [b, a] = closedPerps([close(1, 29_000_000n), close(2, -5_000_000n)], (m) => m.split(":").pop()!);
  assert.deepEqual([b.symbol, b.pnl, b.size, b.entryPx, b.exitPx, b.marginIn, b.reason], ["TSLA", -5, 1.5, 400, 420, 120, "trim"]);
  assert.equal(a.pnl, 29);
  assert.notEqual(a.id, b.id);
});
