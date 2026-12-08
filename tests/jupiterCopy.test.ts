import assert from "node:assert/strict";
import { test } from "node:test";
import { copyLeverage, parseSubs, planCopy } from "../src/lib/perps/jupiterCopy.ts";

const pos = (market: "SOL" | "ETH" | "BTC", side: "long" | "short", sizeUsd = 100, collateralUsd = 10) => ({ market, side, sizeUsd, collateralUsd });

test("the first look copies nothing the lead already holds", () => {
  assert.deepEqual(planCopy({ seen: null }, [pos("SOL", "long")]), { opens: [], closes: [] });
});

test("a new position is opened and a gone one is closed", () => {
  const p = planCopy({ seen: ["SOL:long", "ETH:short"] }, [pos("SOL", "long"), pos("BTC", "long")]);
  assert.deepEqual(p.opens.map((x) => x.market), ["BTC"]);
  assert.deepEqual(p.closes, ["ETH:short"]);
});

test("a position with no size counts as closed", () => {
  assert.deepEqual(planCopy({ seen: ["SOL:long"] }, [pos("SOL", "long", 0)]).closes, ["SOL:long"]);
});

test("leverage follows the lead within the limits", () => {
  assert.equal(copyLeverage(pos("SOL", "long", 1000, 10), 5, 250), 5);
  assert.equal(copyLeverage(pos("SOL", "long", 30, 10), 10, 250), 3);
  assert.equal(copyLeverage(pos("SOL", "long", 1000, 10), 10, 4), 4);
});

test("kept follows are cleaned", () => {
  const good = { lead: "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin", amount: 50, maxLeverage: 5, startedAt: 1, seen: ["SOL:long"], held: { "SOL:long": "x" }, checkedAt: 2 };
  assert.equal(parseSubs([good, { ...good, lead: "nope" }, { ...good, amount: 1 }]).length, 1);
  assert.deepEqual(parseSubs("x"), []);
});

test("a watch needs no amount and keeps none", () => {
  const w = parseSubs([{ lead: "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin", mode: "watch", amount: 999999, held: {}, seen: null }]);
  assert.equal(w.length, 1);
  assert.equal(w[0].mode, "watch");
  assert.equal(w[0].amount, 0);
});
