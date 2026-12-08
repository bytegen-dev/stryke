import assert from "node:assert/strict";
import { test } from "node:test";
import { createMemoryCopyStore } from "../src/lib/copy/store.ts";
import type { CopySettings } from "../src/lib/perps/copy.ts";
import type { LiveFill } from "../src/lib/perps/hyperliquid.ts";
import type { PerpMarket } from "../src/lib/perps/markets.ts";
import { newAccount, openPosition, parseAccount } from "../src/lib/perps/paper.ts";
import { approveEvent, runCopyTick, settleDemoCopies, type CopyDeps } from "../src/lib/server/copyWorker.ts";

const btc = { name: "BTC", symbol: "BTC", maxLeverage: 40 } as PerpMarket;
const S: CopySettings = { sizing: "ratio", amount: 5_000, leverage: 10, maxEntry: 1_000, skip: [] };
const fill = (o: Partial<LiveFill>): LiveFill => ({ coin: "BTC", px: 50_000, size: 1, dir: "Open Long", closedPnl: 0, fee: 0, time: 100, oid: 1, tid: 1, startPosition: 0, liquidation: false, ...o });

function setup(fills: LiveFill[]) {
  const store = createMemoryCopyStore();
  const ran: unknown[] = [];
  const pushed: string[] = [];
  let clock = Date.now();
  const d: CopyDeps = {
    store,
    markets: async () => new Map([["BTC", btc]]),
    fills: async (_l, after) => fills.filter((f) => f.time > after),
    leadValue: async () => 100_000,
    notify: async (_a, p) => void pushed.push(p[0].title),
    execute: async (_s, orders) => (ran.push(orders), { ok: true, note: "" }),
    held: async () => null,
    now: () => clock,
  };
  return { d, store, ran, pushed, setClock: (ms: number) => (clock = ms) };
}
const sub = (store: ReturnType<typeof createMemoryCopyStore>, confirm: boolean, mode: "live" | "demo" = "live") => store.addSub({ accountId: "a", mode, wallet: "", lead: "0xlead00", leadName: "", settings: S, confirm, notify: true, cursorMs: 50 });

test("auto copy carries a new fill out at once and never twice", async () => {
  const t = setup([fill({})]);
  await sub(t.store, false);
  assert.equal(await runCopyTick(t.d), 1);
  assert.equal(await runCopyTick(t.d), 0);
  assert.equal(t.ran.length, 1);
  assert.equal(t.pushed.length, 1);
  assert.equal((await t.store.listEvents("a", 10))[0].status, "done");
});

test("fills from before the copy began are ignored", async () => {
  const t = setup([fill({ time: 40 })]);
  await sub(t.store, false);
  assert.equal(await runCopyTick(t.d), 0);
  assert.equal(t.ran.length, 0);
});

test("ask first waits, then approving carries it out; late approval expires", async () => {
  const t = setup([fill({})]);
  await sub(t.store, true);
  await runCopyTick(t.d);
  assert.equal(t.ran.length, 0);
  const [ev] = await t.store.listEvents("a", 10);
  assert.equal(ev.status, "pending");
  assert.equal((await approveEvent(t.d, "a", ev.id)).ok, true);
  assert.equal(t.ran.length, 1);
  assert.equal((await approveEvent(t.d, "a", ev.id)).ok, false);

  const late = setup([fill({})]);
  await sub(late.store, true);
  await runCopyTick(late.d);
  const [e2] = await late.store.listEvents("a", 10);
  late.setClock(e2.createdAt + 3 * 60_000);
  assert.equal((await approveEvent(late.d, "a", e2.id)).ok, false);
  assert.equal((await late.store.getEvent("a", e2.id))?.status, "expired");
});

test("a pass for one trader leaves the other traders alone", async () => {
  const t = setup([fill({})]);
  await sub(t.store, false);
  assert.equal(await runCopyTick(t.d, ["0xsomeoneelse"]), 0);
  assert.equal(t.ran.length, 0);
  assert.equal(await runCopyTick(t.d, ["0xlead00"]), 1);
  assert.equal(t.ran.length, 1);
});

test("a practice copy always waits for the person: their demo account is theirs to sign for", async () => {
  const t = setup([fill({})]);
  await sub(t.store, false, "demo");
  assert.equal(await runCopyTick(t.d), 1);
  assert.equal(t.ran.length, 0);
  assert.equal((await t.store.listEvents("a", 10))[0].status, "pending");
  assert.match(t.pushed[0], /traded BTC/);
});

test("a trader adding to a position again and again is one question and one notification", async () => {
  const t = setup([fill({ time: 100, oid: 1, tid: 1 }), fill({ time: 101, oid: 2, tid: 2, startPosition: 1 }), fill({ time: 102, oid: 3, tid: 3, startPosition: 2 })]);
  await sub(t.store, true);
  await runCopyTick(t.d);
  const events = await t.store.listEvents("a", 10);
  assert.equal(events.length, 1);
  assert.equal(t.pushed.length, 1);
  const o = events[0].orders[0];
  assert.equal(o.action === "open" && o.margin > 0, true);
});

test("adds that a copy carries out are not each announced", async () => {
  const t = setup([fill({ time: 100, oid: 1, tid: 1 }), fill({ time: 101, oid: 2, tid: 2, startPosition: 1 })]);
  await sub(t.store, false);
  await runCopyTick(t.d);
  assert.equal(t.ran.length, 2);
  assert.equal(t.pushed.length, 1);
});

test("the background settler liquidates a Jupiter demo account on Jupiter's prices, and leaves it alone when it can't read them", async () => {
  const mk = (px: number): PerpMarket => ({ ...btc, symbol: "BTC", szDecimals: 5, maxLeverage: 250, markPx: px, oraclePx: px, midPx: px, buyPx: px, sellPx: px, fundingHourly: 0, takerFee: 0.0006, prevDayPx: null, dayVolumeUsd: 0, openInterestUsd: 0, dex: "jupiter" }) as PerpMarket;
  const now = Math.floor(Date.now() / 1000);
  const opened = openPosition(newAccount(now), { market: "BTC", side: "long", margin: 1_500, leverage: 250 }, mk(47_565), now);
  assert.equal(opened.ok, true);
  if (!opened.ok) return;
  const run = async (jupiterMarkets?: () => Promise<Map<string, PerpMarket>>) => {
    const t = setup([]);
    await t.store.putDemo("jup:acc", JSON.stringify(opened.value.account));
    await settleDemoCopies({ ...t.d, now: () => now * 1000, jupiterMarkets });
    return parseAccount(JSON.parse((await t.store.getDemo("jup:acc"))!))!;
  };
  // Below its liquidation price: closed as liquidated.
  const after = await run(async () => new Map([["BTC", mk(47_420)]]));
  assert.equal(after.positions.length, 0);
  assert.equal(after.history[0].reason, "liquidated");
  // Above it, Jupiter unreachable, or no Jupiter prices given: still open.
  assert.equal((await run(async () => new Map([["BTC", mk(47_565)]]))).positions.length, 1);
  assert.equal((await run(async () => Promise.reject(new Error("down")))).positions.length, 1);
  assert.equal((await run()).positions.length, 1);
});
