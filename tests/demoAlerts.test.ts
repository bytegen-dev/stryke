import assert from "node:assert/strict";
import { test } from "node:test";
import { checkDemo, DEFAULT_DEMO_RULES, freshDemoAlerts, readDemoAlerts } from "../src/lib/paper/alerts.ts";

const pos = (value: number) => [{ mint: "M1", symbol: "AAA", cost: 100, value, openedAt: 1 }];

test("demo alerts start off, with the banner showing", () => {
  const s = freshDemoAlerts();
  assert.equal(s.on, false);
  assert.equal(s.hidden, false);
  assert.deepEqual(readDemoAlerts(null), s);
});

test("nothing is said when a position has not met a rule, and no watching message is sent", () => {
  const r = checkDemo(pos(100), DEFAULT_DEMO_RULES, freshDemoAlerts().memory, 1000);
  assert.deepEqual(r.alerts, []);
});

test("a stop alert fires once", () => {
  const first = checkDemo(pos(60), DEFAULT_DEMO_RULES, freshDemoAlerts().memory, 1000);
  assert.equal(first.alerts.length, 1);
  assert.equal(first.alerts[0].kind, "stop");
  const again = checkDemo(pos(55), DEFAULT_DEMO_RULES, first.memory, 2000);
  assert.deepEqual(again.alerts, []);
});

test("a trim level fires when the gain is reached", () => {
  const r = checkDemo(pos(210), DEFAULT_DEMO_RULES, freshDemoAlerts().memory, 1000);
  assert.deepEqual(r.alerts.map((a) => a.kind), ["trim"]);
});

test("daily limits are ignored in a demo account", () => {
  const r = checkDemo(pos(100), { dailyTarget: 0.01, dailyMaxLoss: 0.01 }, freshDemoAlerts().memory, 1000);
  assert.deepEqual(r.alerts, []);
});

test("a stored value that is not valid gives the defaults", () => {
  assert.deepEqual(readDemoAlerts("not json"), freshDemoAlerts());
  const s = readDemoAlerts(JSON.stringify({ on: true, hidden: "yes", rules: { stopAlertPct: -5 } }));
  assert.equal(s.on, true);
  assert.equal(s.hidden, false);
  assert.deepEqual(s.rules, {});
});

test("what has fired is kept for the account it was kept for", () => {
  assert.equal(freshDemoAlerts().owner, null);
  assert.equal(readDemoAlerts(JSON.stringify({ on: true, owner: "acc_1" })).owner, "acc_1");
  assert.equal(readDemoAlerts(JSON.stringify({ on: true, owner: 5 })).owner, null);
});
