import assert from "node:assert/strict";
import { test } from "node:test";
import { compactCount, perpFills, tokenFills, type FillWord } from "../src/lib/fillRows.ts";

const say = (w: FillWord) => w;
const money = (n: number, unit: string) => `${unit}${n}`;

test("a perps position's open and close each list what the tooltip tells of them, with the result signed", () => {
  const out = perpFills(
    [{ side: "long", openedAt: 10, entryPx: 100, sizeAtOpen: 2, symbol: "BTC", leverage: 5, marginIn: 40 }],
    [{ side: "short", openedAt: 20, closedAt: 30, entryPx: 90, exitPx: 80, size: 1, symbol: "ETH", leverage: 3, marginIn: 30, pnl: 12 }],
    say,
    money,
    String,
  );
  assert.deepEqual(out.open[0], { side: "long", openedAt: 10, entryPx: 100, info: [{ label: "", value: "fillOpenLong" }, { label: "fillSize", value: "2 BTC" }, { label: "fillLeverage", value: "5x" }, { label: "fillMargin", value: "USD40" }] });
  assert.equal(out.closed[0].exitPx, 80);
  assert.deepEqual(out.closed[0].closeInfo, [{ label: "", value: "fillCloseShort" }, { label: "fillSize", value: "1 ETH" }, { label: "fillLeverage", value: "3x" }, { label: "fillResult", value: "+USD12" }]);
  const loss = perpFills([], [{ side: "long", openedAt: 1, closedAt: 2, entryPx: 1, exitPx: 1, size: 1, symbol: "X", leverage: 1, marginIn: 1, pnl: -4 }], say, money, String);
  assert.equal(loss.closed[0].closeInfo?.[3].value, "USD-4");
});

test("a token's buy and sell list what went in and came out, in the wallet's own unit, and only a demo account has a price", () => {
  const out = tokenFills([{ openedAt: 1, cost: 5, tokens: 1500, unit: "SOL" }, { openedAt: 2, cost: 8, tokens: 4, unit: "USD", price: 2 }], [{ openedAt: 3, closedAt: 4, invested: 10, received: 14, result: 4, unit: "SOL" }], say, money, compactCount);
  assert.equal(out.open[0].entryPx, null);
  assert.equal(out.open[1].entryPx, 2);
  assert.deepEqual(out.open[0].info, [{ label: "fillCost", value: "SOL5" }, { label: "fillTokens", value: "1.5K" }]);
  assert.deepEqual(out.closed[0].info, [{ label: "fillPutIn", value: "SOL10" }]);
  assert.deepEqual(out.closed[0].closeInfo, [{ label: "fillTookOut", value: "SOL14" }, { label: "fillResult", value: "+SOL4" }]);
});
