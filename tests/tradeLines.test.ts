import assert from "node:assert/strict";
import { test } from "node:test";
import { tradeLines } from "../src/lib/perps/tradeLines.ts";

test("entry and exit are averaged by size", () => {
  const l = tradeLines([{ size: 1, entryPx: 100 }], [{ size: 3, entryPx: 200, exitPx: 220 }]);
  assert.equal(l.entry, 175);
  assert.equal(l.exit, 220);
});

test("nothing to average gives null", () => {
  assert.deepEqual(tradeLines([], []), { entry: null, exit: null });
  assert.equal(tradeLines([{ size: 2, entryPx: 50 }], []).exit, null);
});
