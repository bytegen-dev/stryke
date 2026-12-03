import assert from "node:assert/strict";
import { test } from "node:test";
import { byName, fillPrice, parseMarkets, type PerpMarket } from "../src/lib/perps/markets.ts";
import {
  closePosition,
  liquidationPx,
  MIN_NOTIONAL,
  newAccount,
  openPosition,
  PAPER_PERPS_START,
  parseAccount,
  pxForReturn,
  setExits,
  settle,
  TAKER_FEE,
  viewAccount,
  type PaperPerpsAccount,
} from "../src/lib/perps/paper.ts";

const T0 = 1_800_000_000;
const close = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} is not ${b}`);

/** A market where every price is `px` unless said otherwise: no spread, so the sums are easy to follow. */
const market = (over: Partial<PerpMarket> = {}): PerpMarket => ({
  name: "BTC",
  symbol: "BTC",
  dex: "",
  szDecimals: 3,
  maxLeverage: 50,
  markPx: 100,
  oraclePx: 100,
  midPx: 100,
  buyPx: 100,
  sellPx: 100,
  fundingHourly: 0,
  prevDayPx: 100,
  dayVolumeUsd: 0,
  openInterestUsd: 0,
  ...over,
});
const at = (px: number, over: Partial<PerpMarket> = {}) => market({ markPx: px, oraclePx: px, midPx: px, buyPx: px, sellPx: px, ...over });
const map = (...ms: PerpMarket[]) => byName(ms);

function opened(order: Partial<Parameters<typeof openPosition>[1]> = {}, m = market()): PaperPerpsAccount {
  const r = openPosition(newAccount(T0), { market: "BTC", side: "long", margin: 100, leverage: 10, ...order }, m, T0);
  assert.ok(r.ok, r.ok ? "" : r.error);
  return r.value.account;
}

test("Hyperliquid's market list is read by position, delisted and broken markets are left out, and an exchange's prefix is not part of the ticker", () => {
  const json = [
    {
      universe: [
        { name: "xyz:TSLA", szDecimals: 3, maxLeverage: 20 },
        { name: "OLD", szDecimals: 1, maxLeverage: 20, isDelisted: true },
        { name: "NOPX", szDecimals: 1, maxLeverage: 20 },
        { name: "BAD", szDecimals: -1, maxLeverage: 20 },
      ],
    },
    [
      { funding: "-0.00001", markPx: "400.5", oraclePx: "400", midPx: "400.4", impactPxs: ["400.3", "400.6"], prevDayPx: "390", dayNtlVlm: "1000", openInterest: "2" },
      { markPx: "1" },
      { markPx: "0" },
      { markPx: "5" },
    ],
  ];
  const [m, ...rest] = parseMarkets(json, "xyz");
  assert.equal(rest.length, 0);
  assert.equal(m.symbol, "TSLA");
  assert.equal(m.dex, "xyz");
  assert.equal(m.sellPx, 400.3);
  assert.equal(m.buyPx, 400.6);
  assert.equal(m.fundingHourly, -0.00001);
  close(m.openInterestUsd, 801);
  assert.equal(fillPrice(m, "buy"), 400.6); // a buy pays the ask side of the book
  assert.equal(fillPrice({ ...m, buyPx: null, midPx: null }, "buy"), 400.5); // with no book, the mark
  assert.deepEqual(parseMarkets(null), []);
  assert.deepEqual(parseMarkets([{ universe: "x" }, []]), []);
});

test("opening fills at the book's price, takes the margin and the fee, and rounds the size down to what the market trades", () => {
  const m = market({ buyPx: 101, szDecimals: 2 });
  const r = openPosition(newAccount(T0), { market: "BTC", side: "long", margin: 100, leverage: 10 }, m, T0);
  assert.ok(r.ok);
  const p = r.value.position;
  assert.equal(p.entryPx, 101);
  assert.equal(p.size, 9.9); // 1,000 / 101 = 9.90099..., down to 2 decimals
  close(p.marginIn, (9.9 * 101) / 10); // the margin is what the rounded size needs
  close(r.value.account.balance, PAPER_PERPS_START - p.marginIn - 9.9 * 101 * TAKER_FEE);
});

test("an order is refused, with a reason, when it breaks a market's limits or the account's", () => {
  const acc = newAccount(T0);
  const try_ = (o: Partial<Parameters<typeof openPosition>[1]>) => openPosition(acc, { market: "BTC", side: "long", margin: 100, leverage: 10, ...o }, market(), T0);
  const err = (r: ReturnType<typeof try_>) => (r.ok ? "" : r.error);
  assert.match(err(try_({ leverage: 51 })), /1x to 50x/);
  assert.match(err(try_({ leverage: 2.5 })), /1x to 50x/);
  assert.match(err(try_({ margin: 0.5, leverage: 1 })), new RegExp(`\\$${MIN_NOTIONAL}`));
  assert.match(err(try_({ margin: PAPER_PERPS_START })), /Not enough balance/); // the fee comes on top
  assert.match(err(try_({ margin: Number.NaN })), /an amount/);
  assert.match(err(openPosition(acc, { market: "BTC", side: "long", margin: 100, leverage: 10 }, undefined, T0)), /isn't available/);
  assert.match(err(openPosition(opened(), { market: "BTC", side: "short", margin: 100, leverage: 10 }, market(), T0)), /Close it before going short/);
  assert.match(err(openPosition(opened(), { market: "BTC", side: "long", margin: 100, leverage: 2 }, market(), T0)), /at 10x/);
});

test("an order on the same side and leverage adds to the open position: the entry is the average by size, and the stop and take profit stay", () => {
  // 10 BTC long at 100 (100 margin at 10x), then 100 more margin at 90: 11.111 BTC more.
  const acc = opened({ stopPx: 92, trims: [{ px: 150, fraction: 0.5 }] });
  const r = openPosition(acc, { market: "BTC", side: "long", margin: 100, leverage: 10 }, at(90), T0 + 60);
  assert.ok(r.ok, r.ok ? "" : r.error);
  const { account, position: p } = r.value;
  assert.equal(account.positions.length, 1);
  close(p.size, 21.111);
  close(p.entryPx, (10 * 100 + 11.111 * 90) / 21.111);
  close(p.marginIn, 100 + (11.111 * 90) / 10);
  close(p.sizeAtOpen, 21.111);
  assert.equal(p.stopPx, 92);
  assert.deepEqual(p.trims, [{ px: 150, fraction: 0.5 }]);
  close(account.balance, acc.balance - (11.111 * 90) / 10 - 11.111 * 90 * TAKER_FEE);
  // Adding higher up can lift the liquidation price past the stop: refused, and nothing changes.
  assert.ok(!openPosition(acc, { market: "BTC", side: "long", margin: 100, leverage: 10 }, at(120), T0).ok);
  // A take profit the new average entry would pass is refused, and nothing changes.
  const near = opened({ trims: [{ px: 105, fraction: 1 }] });
  const bad = openPosition(near, { market: "BTC", side: "long", margin: 500, leverage: 10 }, at(110), T0);
  assert.ok(!bad.ok && /take profit/.test(bad.error));
});

test("the liquidation price is where the margin left falls to Hyperliquid's maintenance margin, and the mark crossing it takes the margin", () => {
  // 10 BTC at 100, 10x: 100 of margin. At 50x the maintenance rate is 1%: liquidated at (1,000 - 100) / (10 * 0.99).
  const acc = opened();
  const p = acc.positions[0];
  close(liquidationPx(p)!, 90 / 0.99);
  const short = opened({ side: "short" }).positions[0];
  close(liquidationPx(short)!, 110 / 1.01);
  assert.equal(liquidationPx({ ...p, margin: 1000 }), null); // a long at 1x cannot be liquidated

  assert.equal(settle(acc, map(at(91)), T0).events.length, 0);
  const { account, events } = settle(acc, map(at(90.9)), T0);
  assert.deepEqual(events.map((e) => e.kind), ["liquidated"]);
  assert.equal(account.positions.length, 0);
  close(account.balance, acc.balance); // nothing comes back...
  close(account.history[0].pnl, -(p.marginIn + p.openFee)); // ...and the loss is the margin and the fee, never more
  // A gap far past it loses no more than the margin either.
  close(settle(acc, map(at(1)), T0).account.balance, acc.balance);
});

test("a stop given as a percent of the money put in is a smaller move at higher leverage", () => {
  close(pxForReturn(100, "long", 4, -30), 92.5);
  close(pxForReturn(100, "short", 4, -30), 107.5);
  close(pxForReturn(100, "long", 2, 200), 200);
});

test("a stop must sit between the entry and the liquidation price, and closes the whole position at the book's price once the mark reaches it", () => {
  const bad = openPosition(newAccount(T0), { market: "BTC", side: "long", margin: 100, leverage: 10, stopPx: 101 }, market(), T0);
  assert.equal(bad.ok, false);
  const pastLiq = openPosition(newAccount(T0), { market: "BTC", side: "long", margin: 100, leverage: 10, stopPx: 85 }, market(), T0);
  assert.equal(pastLiq.ok, false);

  const acc = opened({ stopPx: 95 });
  assert.equal(settle(acc, map(at(95.5)), T0).events.length, 0);
  const { account, events } = settle(acc, map(at(94.9, { sellPx: 94.8 })), T0 + 60);
  assert.deepEqual(events.map((e) => e.kind), ["stop"]);
  const h = account.history[0];
  assert.equal(h.exitPx, 94.8);
  assert.equal(h.reason, "stop");
  close(h.pnl, 10 * (94.8 - 100) - 10 * 100 * TAKER_FEE - 10 * 94.8 * TAKER_FEE);
  close(account.balance, PAPER_PERPS_START + h.pnl);
});

test("take-profits sell their share of the opening size, nearest first, and a jump past several takes them all", () => {
  const acc = opened({ trims: [{ px: 130, fraction: 0.5 }, { px: 110, fraction: 0.25 }] });
  assert.deepEqual(acc.positions[0].trims.map((t) => t.px), [110, 130]);

  const first = settle(acc, map(at(115)), T0);
  assert.deepEqual(first.events.map((e) => e.kind), ["trim"]);
  close(first.account.positions[0].size, 7.5);
  assert.equal(first.account.positions[0].trims.length, 1);

  const both = settle(acc, map(at(140)), T0);
  assert.deepEqual(both.events.map((e) => e.kind), ["trim", "trim"]);
  close(both.account.positions[0].size, 2.5);
  assert.ok(both.events.every((e) => e.pnl > 0));

  // A take-profit that would leave less than can be traded takes the rest.
  const all = opened({ margin: 1.5, leverage: 10, trims: [{ px: 110, fraction: 0.5 }] }); // 0.15 BTC: $15, half would leave $8
  const r = settle(all, map(at(111)), T0);
  assert.equal(r.account.positions.length, 0);
  close(r.account.history[0].size, 0.15);
});

test("take-profits must be on the profit side and add up to no more than the position", () => {
  const r1 = openPosition(newAccount(T0), { market: "BTC", side: "short", margin: 100, leverage: 10, trims: [{ px: 110, fraction: 0.5 }] }, market(), T0);
  assert.equal(r1.ok, false);
  const r2 = openPosition(newAccount(T0), { market: "BTC", side: "long", margin: 100, leverage: 10, trims: [{ px: 110, fraction: 0.6 }, { px: 120, fraction: 0.6 }] }, market(), T0);
  assert.equal(r2.ok, false);
});

test("funding is paid by longs and received by shorts when the rate is positive, from the margin, by the hour", () => {
  const m = at(100, { fundingHourly: 0.0001 });
  const long = settle(opened(), map(m), T0 + 7200).account.positions[0];
  close(long.funding, 10 * 100 * 0.0001 * 2);
  close(long.margin, long.marginIn - 0.2);
  const short = settle(opened({ side: "short" }), map(m), T0 + 7200).account.positions[0];
  close(short.margin, short.marginIn + 0.2);
  // Counted once: settling again at the same time pays nothing more.
  const once = settle(settle(opened(), map(m), T0 + 3600).account, map(m), T0 + 3600).account.positions[0];
  close(once.funding, 0.1);
});

test("closing part of a position returns its share, and a part close that would leave too little to trade closes it all", () => {
  const acc = settle(opened(), map(at(100, { fundingHourly: 0.0001 })), T0 + 3600).account;
  const half = closePosition(acc, "p1", 0.5, at(110), T0 + 3600);
  assert.ok(half.ok);
  const p = half.value.positions[0];
  close(p.size, 5);
  close(p.funding, 0.05);
  const h = half.value.history[0];
  close(h.pnl, 5 * 10 - 5 * 100 * TAKER_FEE - 5 * 110 * TAKER_FEE - 0.05);

  const small = opened({ margin: 1.5, leverage: 10 }); // $15
  const r = closePosition(small, "p1", 0.5, market(), T0);
  assert.ok(r.ok);
  assert.equal(r.value.positions.length, 0);

  assert.equal(closePosition(acc, "nope", 1, market(), T0).ok, false);
  assert.equal(closePosition(acc, "p1", 1.5, market(), T0).ok, false);
});

test("a stop and take-profits can be changed or removed later, within the same limits", () => {
  const acc = opened({ stopPx: 95 });
  const moved = setExits(acc, "p1", { stopPx: 97, trims: [{ px: 120, fraction: 1 }] });
  assert.ok(moved.ok);
  assert.equal(moved.value.positions[0].stopPx, 97);
  assert.equal(setExits(acc, "p1", { stopPx: 80 }).ok, false); // past liquidation
  const removed = setExits(acc, "p1", { stopPx: null, trims: [] });
  assert.ok(removed.ok);
  assert.equal(removed.value.positions[0].stopPx, null);
});

test("the account's view adds each position's margin and open result to the balance, and a stored account is read back or refused", () => {
  const acc = opened();
  const v = viewAccount(acc, map(at(105)));
  close(v.positions[0].unrealizedPnl!, 50);
  close(v.positions[0].roePct!, 50);
  close(v.equity, acc.balance + 100 + 50);
  close(v.totalPnl, 50 - 1000 * TAKER_FEE);
  assert.equal(viewAccount(acc, map()).positions[0].unrealizedPnl, null); // a market that can't be priced shows no result

  assert.deepEqual(parseAccount(JSON.parse(JSON.stringify(acc))), acc);
  assert.equal(parseAccount({ balance: "x" }), null);
});
