import assert from "node:assert/strict";
import { test } from "node:test";
import { eventValues, newEvents } from "../src/lib/autopilot/report.ts";
import type { AutopilotEvent } from "../src/lib/autopilot/types.ts";

const ev = (at: number, code: string, data: Record<string, unknown> = {}) => ({ at, code, data }) as unknown as AutopilotEvent;

test("only what is new is reported, oldest first, without the trades passed up", () => {
  const old = [ev(1, "paused")];
  const now = [ev(4, "closed", { pnl: 3 }), ev(3, "waited"), ev(2, "opened"), ev(1, "paused")];
  assert.deepEqual(newEvents(old, now).map((e) => e.code), ["opened", "closed"]);
});

test("money and sides are written for a person", () => {
  assert.deepEqual(eventValues(ev(1, "opened", { side: "long", margin: 1234.5, market: "SOL" }), () => "Long"), { side: "Long", margin: "$1,234.5", market: "SOL" });
});
