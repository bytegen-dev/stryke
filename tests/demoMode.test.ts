import assert from "node:assert/strict";
import { test } from "node:test";
import { LIVE_ONLY_TOOLS, TOOLS } from "../src/lib/agent/tools.ts";

test("demo mode leaves out every tool that can end in a real-money order", () => {
  const left = TOOLS.filter((t) => !LIVE_ONLY_TOOLS.has(t.name)).map((t) => t.name);
  for (const name of ["propose_perp", "propose_live_predict_trade", "propose_strike", "propose_copy"]) assert.ok(!left.includes(name), name);
  for (const name of ["propose_paper_trade", "propose_paper_perp", "propose_predict_trade"]) assert.ok(left.includes(name), name);
});
