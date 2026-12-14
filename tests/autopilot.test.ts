import assert from "node:assert/strict";
import test from "node:test";
import { carryValue } from "../src/lib/autopilot/carry.ts";
import { DECIDE_EVERY, equityOf, kill, pause, progressPct, resume, startState, step } from "../src/lib/autopilot/engine.ts";
import { vetCarry, vetOpen } from "../src/lib/autopilot/guard.ts";
import { cleanStart, planFor } from "../src/lib/autopilot/plan.ts";
import { decide } from "../src/lib/autopilot/strategies.ts";
import type { Lesson } from "../src/lib/journal/lessons.ts";
import type { PerpMarket } from "../src/lib/perps/markets.ts";

const T0 = 1_800_000_000;
const HOUR = 3600;
const APR = (a: number) => a / (24 * 365);

const market = (over: Partial<PerpMarket> = {}): PerpMarket => ({ name: "BTC", symbol: "BTC", dex: "", szDecimals: 4, maxLeverage: 20, markPx: 100, oraclePx: 100, midPx: 100, buyPx: 100.01, sellPx: 99.99, fundingHourly: 0, prevDayPx: 100, dayVolumeUsd: 500_000_000, openInterestUsd: 200_000_000, ...over });
const book = (...ms: PerpMarket[]) => new Map(ms.map((m) => [m.name, m]));
const run = (over: Partial<{ budget: number; targetPct: number; days: number; mode: "steady" | "active" }> = {}) => startState({ budget: 1_000, targetPct: 10, days: 30, mode: "active", ...over }, T0);

test("a goal is rated by the gain it needs in a month, and a harder goal is allowed more leverage but never past the cap", () => {
  assert.deepEqual(planFor(5, 30), { monthlyPct: 5, tier: "realistic", maxLeverage: 2, steadyCanReach: false });
  assert.equal(planFor(3, 30).steadyCanReach, true);
  assert.equal(planFor(20, 30).tier, "ambitious");
  assert.equal(planFor(20, 30).maxLeverage, 3);
  assert.deepEqual([planFor(50, 30).tier, planFor(50, 30).maxLeverage], ["extreme", 5]);
  // A short run scales up: 10% in 10 days is 30% a month.
  assert.equal(planFor(10, 10).tier, "extreme");
});

test("a start request is checked, and says what is wrong in a sentence", () => {
  assert.deepEqual(cleanStart({ budget: "1000", targetPct: 20, days: 30, mode: "steady" }), { ok: true, value: { budget: 1000, targetPct: 20, days: 30, mode: "steady" } });
  for (const bad of [{ budget: 50 }, { budget: 1000, targetPct: 500 }, { budget: 1000, targetPct: 10, days: 1 }, { budget: 1000, targetPct: 10, days: 30, mode: "wild" }, null]) assert.equal(cleanStart(bad).ok, false);
});

test("the limits refuse an order past the leverage, size, position or exposure caps, whatever sent it", () => {
  const s = run({ targetPct: 5 });
  const m = market();
  assert.equal(vetOpen(s, { leverage: 2, margin: 100 }, m), null);
  assert.equal(vetOpen(s, { leverage: 3, margin: 100 }, m), "leverage");
  assert.equal(vetOpen(s, { leverage: 2, margin: 400 }, m), "size");
  assert.equal(vetOpen(s, { leverage: 2, margin: 100 }, market({ dex: "xyz" })), "market");
  assert.equal(vetOpen({ ...s, status: "paused" }, { leverage: 2, margin: 100 }, m), "not_running");
  assert.equal(vetCarry(s, 500, m), "size");
  assert.equal(vetCarry(s, 200, m), null);
});

test("steady mode opens a hedged position on the best funding and earns it, and the price does not matter", () => {
  const s0 = run({ mode: "steady", targetPct: 3 });
  const eth = market({ name: "ETH", symbol: "ETH", fundingHourly: APR(0.3) });
  const btc = market({ fundingHourly: APR(0.1) });
  const a = decide(s0, book(btc, eth), T0, { rules: [] });
  assert.equal(a[0].type, "carry_open");
  assert.equal(a[0].type === "carry_open" && a[0].market.name, "ETH");
  const first = step(s0, book(btc, eth), T0);
  assert.equal(first.state.carry.length, 1);
  const cash = first.state.account.balance;
  assert.ok(cash < 1_000 && cash > 0);
  // A day later: funding is counted at the market's rate, and a price that moved changes nothing.
  const moved = book(btc, { ...eth, markPx: 150, oraclePx: 150 });
  const later = step(first.state, moved, T0 + 24 * HOUR + 1);
  const leg = later.state.carry[0];
  assert.ok(Math.abs(leg.funding - leg.capital * APR(0.3) * 24) < 0.01);
  assert.ok(carryValue(leg) > 2 * leg.capital);
  assert.equal(later.state.carry.length, 1);
});

test("steady mode leaves when funding turns negative, and not before the minimum hold when it only thins", () => {
  let s = step(run({ mode: "steady", targetPct: 3 }), book(market({ fundingHourly: APR(0.3) })), T0).state;
  const thin = book(market({ fundingHourly: APR(0.01) }));
  s = step(s, thin, T0 + DECIDE_EVERY + 1).state;
  assert.equal(s.carry.length, 1);
  const negative = book(market({ fundingHourly: -APR(0.05) }));
  const out = step(s, negative, T0 + 2 * DECIDE_EVERY + 2).state;
  assert.equal(out.carry.length, 0);
  assert.equal(out.events[0].code, "carry_closed");
  assert.equal(out.events[0].data.why, "negative");
});

test("active mode fades a crowd that has piled in, with a stop and a take-profit, and not otherwise", () => {
  const s0 = run({ targetPct: 20 });
  assert.equal(decide(s0, book(market()), T0, { rules: [] })[0].type, "wait");
  const crowded = market({ fundingHourly: APR(0.6), markPx: 105, oraclePx: 105, prevDayPx: 100, midPx: 105, buyPx: 105.01, sellPx: 104.99 });
  const [a] = decide(s0, book(crowded), T0, { rules: [] });
  assert.equal(a.type, "open");
  if (a.type !== "open") return;
  assert.equal(a.side, "short");
  assert.equal(a.leverage, 3);
  assert.ok(a.stopPx > 105 && a.takePx < 105);
  const after = step(s0, book(crowded), T0);
  assert.equal(after.state.account.positions.length, 1);
  assert.equal(after.notes[0].kind, "open");
  assert.equal(after.notes[0].side, "short");
  // The funding is high but the price is not running with it: no crowd.
  assert.equal(decide(s0, book(market({ fundingHourly: APR(0.6) })), T0, { rules: [] })[0].type, "wait");
});

test("a rule in the journal against a direction in a market stops Autopilot repeating it", () => {
  const s0 = run({ targetPct: 20 });
  const crowded = market({ fundingHourly: APR(0.6), markPx: 105, oraclePx: 105, prevDayPx: 100 });
  const rule: Lesson = { type: "rule", scope: { by: "market", market: "BTC", kind: "perp", direction: -1 }, wins: 1, total: 4, avgReturnPct: -6, evidence: [] };
  const [a] = decide(s0, book(crowded), T0, { rules: [rule] });
  assert.deepEqual(a, { type: "wait", why: "journal_rule" });
  assert.equal(decide(s0, book(crowded), T0, { rules: [{ ...rule, type: "setup" }] })[0].type, "open");
});

test("it decides only every so often, and a paused run settles but does not trade", () => {
  const crowded = book(market({ fundingHourly: APR(0.6), markPx: 105, oraclePx: 105, prevDayPx: 100 }));
  const s1 = step(run({ targetPct: 20 }), crowded, T0).state;
  const s2 = step({ ...s1, account: { ...s1.account, positions: [] } }, crowded, T0 + 60).state;
  assert.equal(s2.account.positions.length, 0);
  const paused = pause(run({ targetPct: 20 }), T0);
  assert.equal(step(paused, crowded, T0 + 2 * DECIDE_EVERY).state.account.positions.length, 0);
  assert.equal(resume(paused, T0).status, "running");
});

test("reaching the target closes everything and puts the profit in the vault", () => {
  let s = step(run({ targetPct: 10 }), book(market({ fundingHourly: APR(0.6), markPx: 105, oraclePx: 105, prevDayPx: 100 })), T0).state;
  // The market falls enough for the short to gain beyond the target (10% of 1000).
  const p = s.account.positions[0];
  const px = p.entryPx * 0.6;
  const down = book(market({ markPx: px, oraclePx: px, midPx: px, buyPx: px, sellPx: px, fundingHourly: 0 }));
  s = step(s, down, T0 + HOUR).state;
  assert.equal(s.status, "target_hit");
  assert.equal(s.account.positions.length, 0);
  assert.ok(s.vault > 0);
  assert.equal(Math.round(s.account.balance), 1_000);
  assert.ok(progressPct(s, equityOf(s, down)) >= 100);
});

test("a fall past the drawdown limit closes everything and stops", () => {
  let s = step(run({ targetPct: 50 }), book(market({ fundingHourly: APR(0.6), markPx: 105, oraclePx: 105, prevDayPx: 100 })), T0).state;
  const p = s.account.positions[0];
  // Up 4%: a 3x short on $300 margin loses about $36, which is past 3% of equity but before its 25% stop. Lower the limit to see it trip.
  s = { ...s, config: { ...s.config, maxDrawdownPct: 3 } };
  const px = p.entryPx * 1.04;
  s = step(s, book(market({ markPx: px, oraclePx: px, midPx: px, buyPx: px, sellPx: px })), T0 + HOUR).state;
  assert.equal(s.status, "drawdown");
  assert.equal(s.account.positions.length, 0);
  assert.equal(s.events[0].code, "drawdown");
});

test("the deadline ends a run, and the kill switch closes everything at once", () => {
  const crowded = book(market({ fundingHourly: APR(0.6), markPx: 105, oraclePx: 105, prevDayPx: 100 }));
  const s = step(run({ targetPct: 50 }), crowded, T0).state;
  const ended = step(s, crowded, s.config.deadline + 1).state;
  assert.equal(ended.status, "ended");
  assert.equal(ended.account.positions.length, 0);
  const stopped = kill(s, crowded, T0 + 5);
  assert.equal(stopped.status, "stopped");
  assert.equal(stopped.account.positions.length, 0);
  assert.equal(stopped.events[0].code, "killed");
  // A finished run is left as it is.
  assert.equal(step(stopped, crowded, T0 + 99).state, stopped);
});

test("a stop is honoured by the practice engine and shows up in the feed", () => {
  let s = step(run({ targetPct: 50 }), book(market({ fundingHourly: APR(0.6), markPx: 105, oraclePx: 105, prevDayPx: 100 })), T0).state;
  const p = s.account.positions[0];
  assert.ok(p.stopPx);
  // Price rises to the stop (25% of margin at 3x is about 8.3% on the price). Raise the drawdown limit so the stop, not the limit, ends it.
  s = { ...s, config: { ...s.config, maxDrawdownPct: 50 } };
  const px = p.stopPx! * 1.001;
  s = step(s, book(market({ markPx: px, oraclePx: px, midPx: px, buyPx: px, sellPx: px })), T0 + HOUR).state;
  assert.equal(s.account.positions.length, 0);
  assert.ok(s.events.some((e) => e.code === "stop"));
});
