import assert from "node:assert/strict";
import { test } from "node:test";
import { startState } from "../src/lib/autopilot/engine.ts";
import { killLive, stepLive, type LiveIo, type LiveRead } from "../src/lib/autopilot/live.ts";
import { createMemoryAutopilotStore } from "../src/lib/autopilot/store.ts";
import type { AutopilotState } from "../src/lib/autopilot/types.ts";
import type { PerpMarket } from "../src/lib/perps/markets.ts";
import type { PerpAction } from "../src/lib/perps/signed.ts";

const NOW = 1_800_000_000;
const WALLET = "0x" + "a".repeat(40);
// A crowded long: funding high and the price up on the day, so Active shorts it.
const market = { name: "BTC", symbol: "BTC", dex: "", asset: 0, szDecimals: 4, maxLeverage: 40, markPx: 106, prevDayPx: 100, fundingHourly: 1 / 8760, dayVolumeUsd: 1e9, openInterestUsd: 1e9 } as unknown as PerpMarket;
const markets = new Map([["BTC", market]]);

const start = (): AutopilotState => startState({ budget: 500, targetPct: 20, days: 30, mode: "active", wallet: WALLET }, NOW - 1000);

/** A pretend Hyperliquid account: an open puts a position and its stop on it, a close takes them off. */
function exchange(opts: { noStop?: boolean; own?: boolean } = {}) {
  const read: LiveRead = { summary: { accountValue: 1000, marginUsed: 0, withdrawable: 1000, positions: [] }, orders: [], fills: [] };
  const position = (coin: string) => ({ coin, side: "short" as const, size: 3, entryPx: 106, leverage: 2, isCross: false, liquidationPx: null, marginUsed: 150, unrealizedPnl: 0, roePct: 0, funding: 0 });
  if (opts.own) read.summary.positions.push(position("BTC") as never);
  const sent: PerpAction[] = [];
  const io: LiveIo = {
    read: async () => structuredClone(read),
    save: async () => {},
    act: async (a) => {
      sent.push(a);
      if (a.action === "open") {
        read.summary.positions.push(position(a.market) as never);
        if (!opts.noStop) read.orders.push({ coin: a.market, oid: 1, isBuy: true, size: 3, limitPx: 0, triggerPx: 120, tpsl: "sl", reduceOnly: true, wholePosition: false });
      }
      if (a.action === "close") {
        read.summary.positions = [];
        read.orders = [];
        read.fills.push({ coin: a.id, px: 106, size: 3, dir: "Close Short", closedPnl: -4, fee: 1, time: NOW * 1000, oid: 2, tid: 2, startPosition: -3, liquidation: false });
      }
      return { ok: true };
    },
  };
  return { io, sent, read };
}

test("it opens with a stop loss, and stop closes what it opened and counts the result", async () => {
  const x = exchange();
  const s = await stepLive(start(), markets, NOW, x.io);
  assert.equal(x.sent[0].action, "open");
  assert.ok(x.sent[0].action === "open" && x.sent[0].stopPx && x.sent[0].stopPx > 106);
  assert.equal(s.live!.holdings.length, 1);
  const killed = await killLive(s, x.io, NOW + 60);
  assert.equal(killed.state.status, "stopped");
  assert.equal(killed.state.live!.holdings.length, 0);
  assert.equal(killed.state.live!.realized, -5);
});

test("a position whose stop did not get set is closed", async () => {
  const x = exchange({ noStop: true });
  let s = await stepLive(start(), markets, NOW, x.io);
  s = await stepLive(s, markets, NOW + 60, x.io);
  assert.equal(x.sent.at(-1)!.action, "close");
  assert.equal(s.live!.holdings.length, 0);
});

test("it leaves a market the person already holds alone", async () => {
  const x = exchange({ own: true });
  await stepLive(start(), markets, NOW, x.io);
  assert.equal(x.sent.length, 0);
});

test("a run is held by one caller until it lets go or its lease runs out", async () => {
  const store = createMemoryAutopilotStore();
  assert.equal(await store.lock("a", 1000, 500), true);
  assert.equal(await store.lock("a", 1200, 500), false);
  assert.equal(await store.lock("a", 1600, 500), true);
  await store.unlock("a");
  assert.equal(await store.lock("a", 1601, 500), true);
});

test("closing its share leaves the person's own part and forgets the holding", async () => {
  const x = exchange();
  const s = await stepLive(start(), markets, NOW, x.io);
  x.read.summary.positions[0].size = 10;
  const act = x.io.act;
  x.io.act = async (a, r) => {
    if (a.action !== "close") return act(a, r);
    x.sent.push(a);
    x.read.summary.positions[0].size -= 3;
    return { ok: true };
  };
  const killed = await killLive(s, x.io, NOW + 60);
  assert.equal(killed.state.live!.holdings.length, 0);
  assert.equal(x.sent.filter((a) => a.action === "close").length, 1);
});
