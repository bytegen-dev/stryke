import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanName, exportPreset, importPreset } from "../src/lib/rules/presets.ts";
import { DEFAULT_PERP_RULES, evaluatePerps, parsePerpRules, PERP_PRESETS, type WatchedPerp } from "../src/lib/perps/rules.ts";

const pos = (o: Partial<WatchedPerp> = {}): WatchedPerp => ({ id: "p1", symbol: "BTC", side: "long", openedAt: 1, markPx: 100, liquidationPx: 60, stopPx: 90, roePct: 0, ...o });

test("our perps presets are all valid", () => {
  for (const p of PERP_PRESETS) assert.deepEqual(parsePerpRules(p.rules), p.rules, p.name);
});

test("only valid perps rules are kept", () => {
  assert.deepEqual(parsePerpRules({ lossPct: -3, profitPct: 50, liquidationPct: 99, noStop: "yes", x: 1 }), { profitPct: 50 });
  assert.deepEqual(parsePerpRules(null), {});
});

test("nothing fires inside the lines", () => {
  assert.deepEqual(evaluatePerps([pos()], DEFAULT_PERP_RULES, [], 1).alerts, []);
});

test("a loss alert fires once for a position", () => {
  const a = evaluatePerps([pos({ roePct: -35 })], { lossPct: 30 }, [], 1);
  assert.deepEqual(a.alerts.map((x) => x.kind), ["stop"]);
  assert.deepEqual(evaluatePerps([pos({ roePct: -50 })], { lossPct: 30 }, a.fired, 2).alerts, []);
});

test("a profit alert fires", () => {
  assert.deepEqual(evaluatePerps([pos({ roePct: 60 })], { profitPct: 50 }, [], 1).alerts.map((x) => x.kind), ["trim"]);
});

test("liquidation distance is judged against the price", () => {
  const near = evaluatePerps([pos({ markPx: 100, liquidationPx: 95 })], { liquidationPct: 10 }, [], 1);
  assert.deepEqual(near.alerts.map((x) => x.kind), ["liquidation"]);
  assert.deepEqual(evaluatePerps([pos({ markPx: 100, liquidationPx: 60 })], { liquidationPct: 10 }, [], 1).alerts, []);
});

test("a position with no stop is flagged once, and a stop silences it", () => {
  const a = evaluatePerps([pos({ stopPx: null })], { noStop: true }, [], 1);
  assert.equal(a.alerts.length, 1);
  assert.equal(evaluatePerps([pos({ stopPx: null })], { noStop: true }, a.fired, 2).alerts.length, 0);
  assert.equal(evaluatePerps([pos()], { noStop: true }, [], 1).alerts.length, 0);
});

test("a closed position's keys are dropped, so a new one starts fresh", () => {
  const a = evaluatePerps([pos({ roePct: -40 })], { lossPct: 30 }, [], 1);
  const gone = evaluatePerps([], { lossPct: 30 }, a.fired, 2);
  assert.deepEqual(gone.fired, []);
});

test("a position with no price gives nothing to judge", () => {
  assert.deepEqual(evaluatePerps([pos({ roePct: null, markPx: null, liquidationPx: null })], DEFAULT_PERP_RULES, [], 1).alerts.map((x) => x.kind), []);
});

test("perps presets export and import, and are refused as spot", () => {
  const text = exportPreset("perps", "Mine", { lossPct: 20 });
  assert.deepEqual(importPreset("perps", text, parsePerpRules), { ok: true, name: cleanName("Mine"), rules: { lossPct: 20 } });
  assert.equal(importPreset("spot", text, (x) => x).ok, false);
});
