import assert from "node:assert/strict";
import { test } from "node:test";
import { startState } from "../src/lib/autopilot/engine.ts";
import { killLive, stepLive, type LiveIo, type LiveRead } from "../src/lib/autopilot/live.ts";
import { cleanStart } from "../src/lib/autopilot/plan.ts";
import type { AutopilotState } from "../src/lib/autopilot/types.ts";
import type { PerpMarket } from "../src/lib/perps/markets.ts";

const NOW = 1_800_000_000;
const market = (name: string) => ({ name, symbol: name, dex: "", asset: 0, szDecimals: 4, maxLeverage: 40, markPx: 106, prevDayPx: 100, fundingHourly: 1 / 8760, dayVolumeUsd: 1e9, openInterestUsd: 1e9 }) as unknown as PerpMarket;

/** A venue with no stop orders and no fills: positions are all it shows. */
function venue(only?: string[]) {
  const state = { pnl: 0, open: [] as string[], fills: true, sent: [] as string[] };
  const read = (): LiveRead => ({ summary: { accountValue: 1000, marginUsed: 0, withdrawable: 1000, positions: state.open.map((coin) => ({ coin, side: "short" as const, size: 3, entryPx: 0, leverage: 2, isCross: false, liquidationPx: null, marginUsed: 0, unrealizedPnl: state.pnl, roePct: 0, funding: 0 })) }, orders: [], fills: [] });
  const io: LiveIo = {
    watched: true,
    ...(only ? { only } : {}),
    read: async () => read(),
    save: async () => {},
    act: async (a) => {
      state.sent.push(a.action);
      if (a.action === "open" && state.fills) state.open.push(a.market);
      if (a.action === "close") state.open = [];
      return { ok: true };
    },
  };
  return { io, state };
}
const start = (): AutopilotState => startState({ budget: 500, targetPct: 20, days: 30, mode: "active", venue: "jupiter" }, NOW - 1000);

test("Jupiter and Strike runs need no wallet typed in, and only Active trades real money", () => {
  const ok = cleanStart({ budget: 200, targetPct: 10, days: 30, mode: "active", venue: "strike" });
  assert.equal(ok.ok && ok.value.venue, "strike");
  assert.equal(cleanStart({ budget: 200, targetPct: 10, days: 30, mode: "steady", venue: "jupiter" }).ok, false);
});

test("with no stop on the venue, Autopilot closes at the stop itself and counts the loss once", async () => {
  const x = venue();
  let s = await stepLive(start(), new Map([["BTC", market("BTC")]]), NOW, x.io);
  assert.equal(s.live!.holdings.length, 1);
  x.state.pnl = -1;
  s = await stepLive(s, new Map([["BTC", market("BTC")]]), NOW + 60, x.io);
  assert.deepEqual(x.state.sent, ["open"]); // a small loss is left alone
  x.state.pnl = -100;
  s = await stepLive(s, new Map([["BTC", market("BTC")]]), NOW + 120, x.io);
  assert.deepEqual(x.state.sent, ["open", "close"]);
  assert.equal(s.live!.holdings.length, 0);
  assert.equal(s.live!.realized, -100);
  assert.equal(s.events.filter((e) => e.code === "stop").length, 1);
});

test("an order not filled yet is waited for, and a venue's other markets are left out", async () => {
  const x = venue(["SOL"]);
  const s = await stepLive(start(), new Map([["DOGE", market("DOGE")]]), NOW, x.io);
  assert.deepEqual(x.state.sent, []);
  x.state.fills = false;
  const t = await stepLive(s, new Map([["SOL", market("SOL")]]), NOW + 3600, x.io);
  assert.equal(t.live!.holdings.length, 1);
});

test("a close that has not filled yet does not end the run, and an order with no answer stays written down", async () => {
  const x = venue();
  const markets = new Map([["BTC", market("BTC")]]);
  let s = await stepLive(start(), markets, NOW, x.io);
  const slow: LiveIo = { ...x.io, act: async () => ({ ok: true }) };
  const killed = await killLive(s, slow, NOW + 60);
  assert.equal(killed.done, false);
  assert.equal(killed.state.status, "paused");
  const lost: LiveIo = { ...x.io, act: async () => ({ ok: false, error: "no answer", unsure: true }) };
  x.state.open = [];
  s = await stepLive(start(), markets, NOW, lost);
  assert.equal(s.live!.holdings.length, 1);
});
