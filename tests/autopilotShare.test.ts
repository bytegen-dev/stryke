import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanRules, DEFAULT_RULES, exportStrategy, importStrategy } from "../src/lib/autopilot/share.ts";

test("a strategy comes back from its own text", () => {
  const rules = { ...DEFAULT_RULES, stopPct: 10 };
  assert.deepEqual(importStrategy(exportStrategy("active", rules)), { mode: "active", rules });
});

test("an imported strategy cannot loosen the limits, and other text is refused", () => {
  assert.equal(cleanRules({ positionPct: 90 }), null);
  assert.equal(cleanRules({ drawdownPct: 50 }), null);
  assert.equal(importStrategy("hello"), null);
  assert.equal(importStrategy(JSON.stringify({ stryke: "strategy", v: 1, mode: "yolo" })), null);
});
