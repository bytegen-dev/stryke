import assert from "node:assert/strict";
import { test } from "node:test";
import { dayKey, evaluateDay, evaluatePortfolio, evaluatePosition, money, type Memory, type Position, type PositionState, type Rules } from "../src/lib/cotrader/rules.ts";

const MINT = "GKaWJkSUgraALkF5GaCNpomH9ed3Vz6xnKR62WFkpump";
const NOW = 1_795_300_000; // 2026-11-21 in UTC
const SOL = { unit: "SOL" as const };
const pos = (cost: number, symbol?: string): Position => ({ mint: MINT, symbol, cost, openedAt: NOW - 3600 });

/** Runs one position through a series of values, one after another, keeping its state, and returns every alert in order. */
function run(position: Position, rules: Rules, values: number[]) {
  let state: PositionState | null = null;
  const all: ReturnType<typeof evaluatePosition>["alerts"] = [];
  values.forEach((v, i) => {
    const r = evaluatePosition(position, v, rules, state, NOW + i * 60, SOL);
    all.push(...r.alerts);
    state = r.state;
  });
  return { alerts: all, state: state! };
}

test("a position is announced once, when first seen, with what it cost and what it is worth", () => {
  const { alerts } = run(pos(1, "TACC"), {}, [1.2, 1.3, 1.1]);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].kind, "opened");
  assert.equal(alerts[0].title, "Watching TACC");
  assert.match(alerts[0].body, /put in 1\.00 SOL/);
  assert.match(alerts[0].body, /worth 1\.20 SOL/);
  assert.match(alerts[0].body, /\+20%/);
});

test("with no rules nothing but the first sighting is said", () => {
  assert.deepEqual(run(pos(1), {}, [0.1, 5, 0.01]).alerts.map((a) => a.kind), ["opened"]);
});

test("the stop alert fires once when a position is down by the amount, not before, and not again", () => {
  const { alerts } = run(pos(1, "TACC"), { stopAlertPct: 30 }, [0.9, 0.75, 0.69, 0.5, 0.4]);
  const stops = alerts.filter((a) => a.kind === "stop");
  assert.equal(stops.length, 1);
  assert.equal(stops[0].severity, "alert");
  assert.equal(stops[0].key, `${MINT}:stop`);
  assert.equal(stops[0].title, "TACC is down 31%");
  assert.match(stops[0].body, /Your stop alert is -30%/);
  assert.match(stops[0].body, /loss of 0\.31 SOL/);
});

test("a trim level fires once when the gain is reached, saying what you planned to sell", () => {
  const { alerts } = run(pos(1, "TACC"), { trims: [{ atGainPct: 100, sellPct: 50 }] }, [1.5, 1.99, 2.1, 2.5, 1.2, 2.2]);
  const trims = alerts.filter((a) => a.kind === "trim");
  assert.equal(trims.length, 1);
  assert.equal(trims[0].title, "TACC reached +100%");
  assert.match(trims[0].body, /sell 50% at \+100%, about 1\.05 SOL/);
  assert.equal(trims[0].key, `${MINT}:trim:100`);
});

test("when a jump passes several trim levels at once, only the highest is the alert, and the lower ones are not sent later", () => {
  const rules: Rules = { trims: [{ atGainPct: 50, sellPct: 25 }, { atGainPct: 100, sellPct: 50 }, { atGainPct: 300, sellPct: 100 }] };
  const { alerts } = run(pos(1), rules, [1.0, 2.2, 1.4, 2.1]);
  const trims = alerts.filter((a) => a.kind === "trim");
  assert.equal(trims.length, 1);
  assert.equal(trims[0].key, `${MINT}:trim:100`);
  // The next level is still to come.
  const more = run(pos(1), rules, [1.0, 2.2, 4.5]).alerts.filter((a) => a.kind === "trim").map((a) => a.key);
  assert.deepEqual(more, [`${MINT}:trim:100`, `${MINT}:trim:300`]);
});

test("the give-back alert fires when a profitable position falls back by the share of its best profit, and arms again on a new high", () => {
  // Cost 1: peaks at 3 (profit 2), falls to 2 (profit 1, half of the peak profit given back).
  const rules: Rules = { giveBackPct: 50 };
  const first = run(pos(1, "TACC"), rules, [1.5, 3, 2.5, 2.0, 1.8]);
  const gb = first.alerts.filter((a) => a.kind === "give-back");
  assert.equal(gb.length, 1);
  assert.equal(gb[0].title, "TACC has given back 50% of its profit");
  assert.match(gb[0].body, /up 2\.00 SOL \(\+200%\)/);
  // A new high and a second fall is a new alert.
  const again = run(pos(1), rules, [1.5, 3, 2.0, 4, 2.9, 2.5]);
  assert.equal(again.alerts.filter((a) => a.kind === "give-back").length, 2);
});

test("a position never in profit has nothing to give back", () => {
  assert.equal(run(pos(1), { giveBackPct: 10 }, [0.9, 0.7, 0.5]).alerts.filter((a) => a.kind === "give-back").length, 0);
});

test("tokens that cost nothing are watched but the percentage rules do not apply to them", () => {
  const free = pos(0, "AIR");
  const { alerts } = run(free, { stopAlertPct: 30, trims: [{ atGainPct: 100, sellPct: 50 }], giveBackPct: 20 }, [2, 10, 0.5]);
  assert.deepEqual(alerts.map((a) => a.kind), ["opened"]);
  assert.match(alerts[0].body, /cost nothing/);
});

test("a position first seen already past a rule fires it at once", () => {
  const { alerts } = run(pos(1), { stopAlertPct: 30 }, [0.5]);
  assert.deepEqual(alerts.map((a) => a.kind), ["opened", "stop"]);
});

test("the address is used for the name when there is no ticker", () => {
  assert.equal(run(pos(1), {}, [1]).alerts[0].title, "Watching GKaW…pump");
});

test("the day's target and loss limit each fire once a day, and a new day starts clean", () => {
  const rules: Rules = { dailyTarget: 2, dailyMaxLoss: 1 };
  let r = evaluateDay(1, rules, null, NOW, SOL);
  assert.equal(r.alerts.length, 0);
  r = evaluateDay(2.5, rules, r.state, NOW + 60, SOL);
  assert.deepEqual(r.alerts.map((a) => [a.kind, a.key]), [["daily-target", `day:${dayKey(NOW)}:target`]]);
  assert.match(r.alerts[0].body, /You set 2\.00 SOL\. Today so far: 2\.50 SOL/);
  r = evaluateDay(3, rules, r.state, NOW + 120, SOL);
  assert.equal(r.alerts.length, 0); // same day, already told
  r = evaluateDay(-1.2, rules, r.state, NOW + 180, SOL);
  assert.deepEqual(r.alerts.map((a) => a.kind), ["daily-loss"]);
  assert.equal(r.alerts[0].severity, "alert");
  // The next day, the same result fires again.
  const tomorrow = evaluateDay(2.5, rules, r.state, NOW + 86400, SOL);
  assert.deepEqual(tomorrow.alerts.map((a) => a.kind), ["daily-target"]);
});

test("the day ends at the person's midnight, not UTC's", () => {
  // 2026-11-21 23:30 UTC is already the 22nd for someone two hours ahead.
  const t = Date.parse("2026-11-21T23:30:00Z") / 1000;
  assert.equal(dayKey(t), "2026-11-21");
  assert.equal(dayKey(t, 120), "2026-11-22");
  assert.equal(dayKey(t, -300), "2026-11-21");
});

test("amounts are written in the person's unit", () => {
  assert.equal(money(1.234, "SOL"), "1.23 SOL");
  assert.equal(money(0.0456, "SOL"), "0.046 SOL");
  assert.equal(money(-2, "SOL"), "-2.00 SOL");
  assert.equal(money(1234.5, "USD"), "$1,235");
  assert.equal(money(0.4, "USD"), "$0.40");
});

test("a portfolio is checked position by position and then the day, and what is no longer held is forgotten", () => {
  const other: Position = { mint: "Other1111111111111111111111111111111111111", symbol: "OTH", cost: 2, openedAt: NOW };
  const rules: Rules = { stopAlertPct: 30, dailyMaxLoss: 1 };
  let memory: Memory = { positions: {}, day: null };
  let r = evaluatePortfolio({ positions: [{ position: pos(1, "TACC"), value: 0.6 }, { position: other, value: 2.2 }], resultToday: -1.5 }, rules, memory, NOW, SOL);
  assert.deepEqual(r.alerts.map((a) => a.kind), ["opened", "stop", "opened", "daily-loss"]);
  memory = r.memory;
  assert.deepEqual(Object.keys(memory.positions).sort(), [MINT, other.mint].sort());
  // Nothing new on the next run.
  r = evaluatePortfolio({ positions: [{ position: pos(1, "TACC"), value: 0.6 }, { position: other, value: 2.2 }], resultToday: -1.5 }, rules, memory, NOW + 60, SOL);
  assert.equal(r.alerts.length, 0);
  // TACC is sold; bought again later it is seen as new.
  r = evaluatePortfolio({ positions: [{ position: other, value: 2.2 }], resultToday: -1.5 }, rules, r.memory, NOW + 120, SOL);
  assert.deepEqual(Object.keys(r.memory.positions), [other.mint]);
  r = evaluatePortfolio({ positions: [{ position: pos(1, "TACC"), value: 1 }, { position: other, value: 2.2 }], resultToday: -1.5 }, rules, r.memory, NOW + 180, SOL);
  assert.deepEqual(r.alerts.map((a) => a.kind), ["opened"]);
});
