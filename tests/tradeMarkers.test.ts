import assert from "node:assert/strict";
import { test } from "node:test";
import { tradeMarkers as markers } from "../src/lib/perps/tradeMarkers.ts";

const HOUR = 3_600_000;
const candles = [0, 1, 2, 3].map((i) => 1_000_000_000_000 + i * HOUR);
// The squares' time and side; the price and details are checked on their own below.
const tradeMarkers = (...a: Parameters<typeof markers>) => markers(...a).map(({ time, side }) => ({ time, side }));
const sec = (ms: number) => Math.floor(ms / 1000);

test("a long's open is a buy and its close a sell, each on the candle it happened in; a short is the other way round", () => {
  const closed = [
    { side: "long" as const, openedAt: sec(candles[0] + 600_000), closedAt: sec(candles[2] + 5) },
    { side: "short" as const, openedAt: sec(candles[1]), closedAt: sec(candles[3] + 1000) },
  ];
  assert.deepEqual(tradeMarkers([], closed, candles), [
    { time: sec(candles[0]), side: "buy" },
    { time: sec(candles[1]), side: "sell" },
    { time: sec(candles[2]), side: "sell" },
    { time: sec(candles[3]), side: "buy" },
  ]);
});

test("a position still open has only its opening square", () => {
  assert.deepEqual(tradeMarkers([{ side: "short", openedAt: sec(candles[2]) }], [], candles), [{ time: sec(candles[2]), side: "sell" }]);
});

test("a fill outside the candles shown is left out, and no candles gives no squares", () => {
  const before = sec(candles[0] - 1000);
  const after = sec(candles[3] + HOUR + 1000);
  assert.deepEqual(tradeMarkers([{ side: "long", openedAt: before }, { side: "long", openedAt: after }, { side: "long", openedAt: 0 }], [], candles), []);
  assert.deepEqual(tradeMarkers([{ side: "long", openedAt: sec(candles[1]) }], [], []), []);
});

test("a square carries the price and details of its fill, and no price when none was kept", () => {
  const rows = [{ label: "Size", value: "2 BTC" }];
  const out = markers([{ side: "long", openedAt: sec(candles[1] + 5), entryPx: 100, info: rows }], [{ side: "short", openedAt: sec(candles[2]), closedAt: sec(candles[3]), entryPx: 0, exitPx: 90, closeInfo: [{ label: "Result", value: "+$5" }] }], candles);
  assert.deepEqual(out.map((m) => [m.side, m.price, m.at]), [["buy", 100, sec(candles[1] + 5)], ["sell", null, sec(candles[2])], ["buy", 90, sec(candles[3])]]);
  assert.deepEqual(out[0].rows, rows);
  assert.deepEqual(out[2].rows, [{ label: "Result", value: "+$5" }]);
  assert.deepEqual(out[1].rows, []);
});
