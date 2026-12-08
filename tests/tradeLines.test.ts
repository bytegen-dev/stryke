import assert from "node:assert/strict";
import { test } from "node:test";
import { tradeLines } from "../src/lib/tradeLines.ts";

test("while a trade is open its average entry (and exit, once some was sold) is the line, and the finished trades before it are forgotten", () => {
  const out = tradeLines([{ entry: 100 }], [{ closedAt: 5, entry: 50, exit: 60 }]);
  assert.deepEqual(out, { entry: 100, exit: null });
  assert.deepEqual(tradeLines([{ entry: 100, exit: 130 }], []), { entry: 100, exit: 130 });
});

test("several open positions are averaged by what each holds", () => {
  const out = tradeLines([{ entry: 10, weight: 1 }, { entry: 40, weight: 3 }], []);
  assert.equal(out.entry, 32.5);
  assert.equal(tradeLines([{ entry: null, weight: 1 }, { entry: 8, weight: 1 }], []).entry, 8);
});

test("with nothing open the latest finished trade's entry and exit are the lines, and with no trade there are none", () => {
  const out = tradeLines([], [{ closedAt: 5, entry: 1, exit: 2 }, { closedAt: 9, entry: 3, exit: 4 }, { closedAt: 7, entry: 5, exit: 6 }]);
  assert.deepEqual(out, { entry: 3, exit: 4 });
  assert.deepEqual(tradeLines([], []), { entry: null, exit: null });
  assert.deepEqual(tradeLines([], [{ closedAt: 1, entry: null, exit: 0 }]), { entry: null, exit: null });
});
