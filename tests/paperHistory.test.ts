import assert from "node:assert/strict";
import { test } from "node:test";
import { getAddressDecoder } from "@solana/kit";
import { decodeTradeEvents } from "../src/lib/paper/history.ts";

const key = (n: number) => new Uint8Array(32).fill(n);
const addr = (n: number) => getAddressDecoder().decode(key(n));

/** A TradeMade event as the program logs it: the eight-byte name, then the fields in order. */
function event(o: { trader: number; mint: number; side: number; tokens: bigint; price: bigint; decimals: number; lamports: bigint; pnl: bigint; n: bigint }, name = [158, 167, 168, 196, 138, 150, 117, 55]): string {
  const b = new Uint8Array(114);
  const v = new DataView(b.buffer);
  b.set(name, 0);
  b.set(key(o.trader), 8);
  b.set(key(o.mint), 40);
  b[72] = o.side;
  v.setBigUint64(73, o.tokens, true);
  v.setBigUint64(81, o.price, true);
  b[89] = o.decimals;
  v.setBigUint64(90, o.lamports, true);
  v.setBigInt64(98, o.pnl, true);
  v.setBigUint64(106, o.n, true);
  return `Program data: ${btoa(String.fromCharCode(...b))}`;
}
const sell = { trader: 1, mint: 2, side: 1, tokens: 5_000_000n, price: 2_000n, decimals: 6, lamports: 10_000n, pnl: -1_500n, n: 7n };

test("a trade is read back from the program's log line, with a loss as a negative number", () => {
  const [t] = decodeTradeEvents(["Program 1111 invoke [1]", event(sell), "Program 1111 success"]);
  assert.deepEqual(
    [t.side, t.mint, t.tokenAmount, t.priceLamports, t.decimals, t.lamports, t.pnlLamports, t.tradeNumber],
    ["sell", addr(2), 5_000_000n, 2_000n, 6, 10_000n, -1_500n, 7n],
  );
  assert.equal(decodeTradeEvents([event({ ...sell, side: 0, pnl: 0n })])[0].side, "buy");
});

test("only the wallet's own trades are read, and lines that are not trades are ignored", () => {
  assert.equal(decodeTradeEvents([event(sell)], addr(1)).length, 1);
  assert.equal(decodeTradeEvents([event(sell)], addr(9)).length, 0);
  assert.equal(decodeTradeEvents([event(sell, [1, 2, 3, 4, 5, 6, 7, 8])]).length, 0); // another event
  assert.equal(decodeTradeEvents(["Program data: AAAA", "Program data: not base64!!", "Program log: hi"]).length, 0);
  assert.equal(decodeTradeEvents([event(sell).slice(0, 60)]).length, 0); // cut short
});

import { closedPaperTrades, type PaperTrade } from "../src/lib/paper/history.ts";

const trade = (n: bigint, side: "buy" | "sell", tokens: bigint, lamports: bigint, mint = "MintA", time = 100 + Number(n)): PaperTrade => ({ signature: `sig${n}`, time, side, mint, tokenAmount: tokens, decimals: 6, priceLamports: 1n, lamports, pnlLamports: 0n, tradeNumber: n });

test("a paper trade runs from the buy that opens a position to the sell that closes it, however many buys and sells are between", () => {
  const [t] = closedPaperTrades([trade(0n, "buy", 1000n, 2_000_000_000n), trade(1n, "buy", 1000n, 3_000_000_000n), trade(2n, "sell", 500n, 1_000_000_000n), trade(3n, "sell", 1500n, 6_000_000_000n)]);
  assert.deepEqual([t.invested, t.received, t.result, t.buys, t.sells, t.openedAt, t.closedAt], [5_000_000_000n, 7_000_000_000n, 2_000_000_000n, 2, 2, 100, 103]);
  assert.ok(Math.abs((t.pct ?? NaN) - 40) < 1e-9);
});

test("a position still open is not a finished paper trade, a coin traded twice is two, and a sell without its buy is left out", () => {
  assert.deepEqual(closedPaperTrades([trade(0n, "buy", 1000n, 1n), trade(1n, "sell", 400n, 1n)]), []);
  const two = closedPaperTrades([trade(0n, "buy", 10n, 5n), trade(1n, "sell", 10n, 6n), trade(2n, "buy", 10n, 5n), trade(3n, "sell", 10n, 4n), trade(4n, "buy", 7n, 1n, "MintB")]);
  assert.deepEqual(two.map((t) => [t.tradeNumber, t.result]), [[3n, -1n], [1n, 1n]]); // newest first
  assert.deepEqual(closedPaperTrades([trade(5n, "sell", 10n, 6n)]), []);
});
