import assert from "node:assert/strict";
import { test } from "node:test";
import { parseTrader, rankTraders, type Trader } from "../src/lib/perps/traders.ts";

const ADDR = "0x5B5d51203a0f9079f8aeb098a6523a13f298c060";
const row = { ethAddress: ADDR, displayName: "  whale  ", accountValue: "5174.39", windowPerformances: [["day", { pnl: "10", roi: "0.1", vlm: "100" }], ["month", { pnl: "85649909.9", roi: "0.639", vlm: "614739836" }]] };

test("a leaderboard row becomes a trader; missing windows read as zero", () => {
  const t = parseTrader(row)!;
  assert.equal(t.address, ADDR.toLowerCase());
  assert.equal(t.name, "whale");
  assert.equal(t.accountValue, 5174.39);
  assert.equal(t.pnl.month, 85649909.9);
  assert.equal(t.roi.day, 0.1);
  assert.equal(t.pnl.week, 0);
});

test("a row without a real address is dropped", () => {
  assert.equal(parseTrader({ ethAddress: "nope" }), null);
  assert.equal(parseTrader(null), null);
  assert.equal(parseTrader({}), null);
});

const mk = (address: string, accountValue: number, pnl: number, roi: number, vlm = 1): Trader => ({ address, name: "", accountValue, pnl: { day: 0, week: 0, month: pnl, allTime: 0 }, roi: { day: 0, week: 0, month: roi, allTime: 0 }, volume: { day: 0, week: 0, month: vlm, allTime: 0 } });

test("ranking by profit or return, leaving out tiny accounts and traders who did not trade", () => {
  const list = [mk("a", 50_000, 100, 0.2), mk("b", 500, 999, 5), mk("c", 80_000, 300, 0.1), mk("d", 90_000, 900, 0.9, 0)];
  assert.deepEqual(rankTraders(list, { window: "month", sort: "pnl" }).map((t) => t.address), ["c", "a"]);
  assert.deepEqual(rankTraders(list, { window: "month", sort: "roi" }).map((t) => t.address), ["a", "c"]);
  assert.equal(rankTraders(list, { window: "month", sort: "pnl", limit: 1 }).length, 1);
  assert.deepEqual(rankTraders(list, { window: "month", sort: "pnl", minValue: 100 }).map((t) => t.address), ["b", "c", "a"]);
});

test("an account whose profit dwarfs what it holds is left out", () => {
  const mk = (address: string, accountValue: number, pnl: number): Trader => ({ address, name: "", accountValue, pnl: { day: pnl, week: pnl, month: pnl, allTime: pnl }, roi: { day: 0.1, week: 0.1, month: 0.1, allTime: 0.1 }, volume: { day: 1, week: 1, month: 1, allTime: 1 } });
  const out = rankTraders([mk("a", 5_000, 85_000_000), mk("b", 50_000, 100_000)], { window: "month", sort: "pnl" });
  assert.deepEqual(out.map((t) => t.address), ["b"]);
});
