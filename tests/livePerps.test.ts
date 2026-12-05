import assert from "node:assert/strict";
import { test } from "node:test";
import type { ExchangeResult, LiveOrder, LiveSummary } from "../src/lib/perps/hyperliquid.ts";
import { liveView } from "../src/lib/perps/live.ts";
import type { PerpMarket } from "../src/lib/perps/markets.ts";
import { nextNonce, runLiveAction } from "../src/lib/server/livePerps.ts";

const market = (over: Partial<PerpMarket> = {}): PerpMarket => ({
  name: "ETH",
  symbol: "ETH",
  dex: "",
  asset: 1,
  szDecimals: 4,
  maxLeverage: 25,
  markPx: 3000,
  oraclePx: 3000,
  midPx: 3000,
  buyPx: 3001,
  sellPx: 2999,
  fundingHourly: 0,
  prevDayPx: 2900,
  dayVolumeUsd: 1,
  openInterestUsd: 1,
  ...over,
});
const markets = new Map([["ETH", market()], ["xyz:TSLA", market({ name: "xyz:TSLA", symbol: "TSLA", dex: "xyz", asset: 110001 })]]);
const empty: LiveSummary = { accountValue: 1000, marginUsed: 0, withdrawable: 1000, positions: [] };
const holding: LiveSummary = { accountValue: 1000, marginUsed: 300, withdrawable: 700, positions: [{ coin: "ETH", side: "long", size: 0.5, entryPx: 2900, leverage: 5, isCross: false, liquidationPx: 2400, marginUsed: 300, unrealizedPnl: 50, roePct: 16.6, funding: 0.4 }] };
const WALLET = "0x1111111111111111111111111111111111111111";
const stop: LiveOrder = { coin: "ETH", oid: 41, isBuy: false, size: 0.5, limitPx: 2300, triggerPx: 2500, tpsl: "sl", reduceOnly: true, wholePosition: false };

/** A pretend exchange: records each action and answers each in turn (ok, every order filled, unless told otherwise). */
function exchange(answers: ExchangeResult[] = []) {
  const sent: Record<string, unknown>[] = [];
  const send = async (action: object): Promise<ExchangeResult> => {
    sent.push(action as Record<string, unknown>);
    return answers.shift() ?? { ok: true, statuses: [{ filled: { totalSz: 0.33, avgPx: 3001, oid: 7 } }] };
  };
  return { sent, send };
}

test("opening sets isolated leverage, buys at market with room for slippage, then sets the stop on what filled", async () => {
  const x = exchange();
  const r = await runLiveAction({ action: "open", market: "ETH", side: "long", margin: 200, leverage: 5, stopPx: 2800, trims: null }, { summary: empty, orders: [] }, markets, x.send, WALLET);
  assert.deepEqual(r, { ok: true });
  assert.deepEqual(x.sent[0], { type: "updateLeverage", asset: 1, isCross: false, leverage: 5 });
  const order = (x.sent[1].orders as Record<string, unknown>[])[0];
  // $200 at 5x is $1000 of ETH at 3001: 0.3332, bought with up to 5% slippage.
  assert.deepEqual({ a: order.a, b: order.b, s: order.s, r: order.r, t: order.t }, { a: 1, b: true, s: "0.3332", r: false, t: { limit: { tif: "Ioc" } } });
  assert.equal(order.p, "3151.1");
  const exit = (x.sent[2].orders as Record<string, unknown>[])[0];
  assert.deepEqual({ b: exit.b, s: exit.s, r: exit.r, t: exit.t }, { b: false, s: "0.33", r: true, t: { trigger: { isMarket: true, triggerPx: "2800", tpsl: "sl" } } });
});

test("an order Hyperliquid refuses comes back in its words, and nothing else is sent", async () => {
  const x = exchange([{ ok: true, statuses: [] }, { ok: true, statuses: [{ error: "Insufficient margin to place order. asset=1" }] }]);
  const r = await runLiveAction({ action: "open", market: "ETH", side: "long", margin: 200, leverage: 5, stopPx: 2800 }, { summary: empty, orders: [] }, markets, x.send, WALLET);
  assert.deepEqual(r, { ok: false, error: "Insufficient margin to place order." });
  assert.equal(x.sent.length, 2);
});

test("orders that can't go are refused before anything is sent", async () => {
  const x = exchange();
  const run = (a: Parameters<typeof runLiveAction>[0], summary = empty) => runLiveAction(a, { summary, orders: [] }, markets, x.send, WALLET);
  const flip = await run({ action: "open", market: "ETH", side: "short", margin: 50, leverage: 2 }, holding);
  assert.ok(!flip.ok && /Close it before going short/.test(flip.error));
  assert.equal((await run({ action: "open", market: "ETH", side: "long", margin: 5000, leverage: 2 })).ok, false);
  assert.equal((await run({ action: "open", market: "ETH", side: "long", margin: 1, leverage: 2 })).ok, false);
  assert.equal((await run({ action: "open", market: "ETH", side: "long", margin: 50, leverage: 2, stopPx: 3100 })).ok, false);
  assert.equal((await run({ action: "reset" })).ok, false);
  assert.equal(x.sent.length, 0);
});

test("adding to a position keeps its leverage and sends no leverage change", async () => {
  const x = exchange();
  await runLiveAction({ action: "open", market: "ETH", side: "long", margin: 100, leverage: 10 }, { summary: holding, orders: [] }, markets, x.send, WALLET);
  assert.equal(x.sent.length, 1);
  assert.equal(x.sent[0].type, "order");
});

test("closing all sells the whole size reduce-only, then takes its stop off the book", async () => {
  const x = exchange();
  const r = await runLiveAction({ action: "close", id: "ETH", fraction: 1 }, { summary: holding, orders: [stop] }, markets, x.send, WALLET);
  assert.deepEqual(r, { ok: true });
  const order = (x.sent[0].orders as Record<string, unknown>[])[0];
  assert.deepEqual({ b: order.b, s: order.s, r: order.r }, { b: false, s: "0.5", r: true });
  assert.deepEqual(x.sent[1], { type: "cancel", cancels: [{ a: 1, o: 41 }] });
});

test("closing part leaves the stop in place", async () => {
  const x = exchange();
  await runLiveAction({ action: "close", id: "ETH", fraction: 0.5 }, { summary: holding, orders: [stop] }, markets, x.send, WALLET);
  assert.equal(x.sent.length, 1);
  assert.equal((x.sent[0].orders as Record<string, unknown>[])[0].s, "0.25");
});

test("new exits replace the waiting ones; one left out stays", async () => {
  const x = exchange();
  await runLiveAction({ action: "exits", id: "ETH", stopPx: 2600, trims: [{ px: 3500, fraction: 0.5 }] }, { summary: holding, orders: [stop] }, markets, x.send, WALLET);
  assert.deepEqual(x.sent[0], { type: "cancel", cancels: [{ a: 1, o: 41 }] });
  const placed = x.sent[1].orders as { s: string; t: { trigger: { tpsl: string; triggerPx: string } } }[];
  assert.deepEqual(placed.map((o) => [o.t.trigger.tpsl, o.t.trigger.triggerPx, o.s]), [["sl", "2600", "0.5"], ["tp", "3500", "0.25"]]);

  const y = exchange();
  await runLiveAction({ action: "exits", id: "ETH", trims: [{ px: 3500, fraction: 1 }] }, { summary: holding, orders: [stop] }, markets, y.send, WALLET);
  assert.equal(y.sent.length, 1, "the stop is kept, so nothing is cancelled");
});

test("the account is drawn as the screens draw a paper one", () => {
  const view = liveView(
    holding,
    [stop, { ...stop, oid: 42, tpsl: "tp", triggerPx: 3400, size: 0, wholePosition: true }],
    [
      { coin: "ETH", px: 3100, size: 0.2, dir: "Close Long", closedPnl: 40, fee: 0.3, time: 1_700_000_100_000, oid: 9, tid: 1, startPosition: 0.7, liquidation: false },
      { coin: "ETH", px: 3100, size: 0.1, dir: "Close Long", closedPnl: 20, fee: 0.1, time: 1_700_000_090_000, oid: 9, tid: 2, startPosition: 0.8, liquidation: false },
      { coin: "ETH", px: 2900, size: 0.8, dir: "Open Long", closedPnl: 0, fee: 1, time: 1_700_000_000_000, oid: 8, tid: 3, startPosition: 0, liquidation: false },
      { coin: "@107", px: 1, size: 1, dir: "Sell", closedPnl: 5, fee: 0, time: 1_700_000_000_000, oid: 6, tid: 4, startPosition: 0, liquidation: false },
    ],
    markets,
  );
  assert.equal(view.balance, 700);
  assert.equal(view.totalPnl, 50);
  const p = view.positions[0];
  assert.deepEqual({ id: p.id, stop: p.stopPx, trims: p.trims, opened: p.openedAt, mark: p.markPx }, { id: "ETH", stop: 2500, trims: [{ px: 3400, fraction: 1 }], opened: 1_700_000_000, mark: 3000 });
  assert.equal(view.history.length, 1, "the two pieces of one close are one trade, and spot is left out");
  const h = view.history[0];
  assert.deepEqual({ size: Number(h.size.toFixed(4)), entry: Math.round(h.entryPx), pnl: Number(h.pnl.toFixed(2)), reason: h.reason }, { size: 0.3, entry: 2900, pnl: 59.6, reason: "close" });
});

test("nonces only go up, even within one millisecond", () => {
  const a = nextNonce(1_000);
  const b = nextNonce(1_000);
  assert.ok(b > a);
});

test("opening on a stock market moves the missing margin over first, then trades, then moves the rest back", async () => {
  const x = exchange();
  const state = { summary: empty, orders: [], mode: "disabled", free: { xyz: 10 } };
  const r = await runLiveAction({ action: "open", market: "xyz:TSLA", side: "long", margin: 100, leverage: 5 }, state, markets, x.send, WALLET);
  assert.deepEqual(r, { ok: true });
  // $100 at 5x with room for a 0.5% fee is $100.50 on the exchange; $10 is there already.
  assert.deepEqual(x.sent[0], { type: "agentSendAsset", destination: WALLET, sourceDex: "", destinationDex: "xyz", token: "USDC:0x6d1e7cde53ba9467b783cb7c530ce054", amount: "90.50", fromSubAccount: "", nonce: 0 });
  assert.deepEqual(x.sent[1], { type: "updateLeverage", asset: 110001, isCross: false, leverage: 5 });
  assert.equal(((x.sent[2].orders as Record<string, unknown>[])[0]).a, 110001);
});

test("an account that shares one balance with the stock markets moves nothing", async () => {
  const x = exchange();
  const r = await runLiveAction({ action: "open", market: "xyz:TSLA", side: "long", margin: 100, leverage: 5 }, { summary: empty, orders: [], mode: "unifiedAccount" }, markets, x.send, WALLET);
  assert.deepEqual(r, { ok: true });
  assert.ok(x.sent.every((s) => s.type !== "agentSendAsset"));
});

test("a stock-market trade can't use more than the main account and the exchange hold together", async () => {
  const x = exchange();
  const r = await runLiveAction({ action: "open", market: "xyz:TSLA", side: "long", margin: 1200, leverage: 2 }, { summary: empty, orders: [], mode: "disabled", free: { xyz: 50 } }, markets, x.send, WALLET);
  assert.ok(!r.ok && /Not enough available/.test(r.error));
  assert.equal(x.sent.length, 0);
});

test("a transfer Hyperliquid refuses stops the trade before an order is sent", async () => {
  const x = exchange([{ ok: false, error: "Insufficient balance for transfer" }]);
  const r = await runLiveAction({ action: "open", market: "xyz:TSLA", side: "long", margin: 100, leverage: 5 }, { summary: empty, orders: [], mode: "disabled", free: {} }, markets, x.send, WALLET);
  assert.deepEqual(r, { ok: false, error: "Your money couldn't be moved to the stock markets: Insufficient balance for transfer" });
  assert.equal(x.sent.length, 1);
});
