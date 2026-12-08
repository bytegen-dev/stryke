import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCandles } from "../src/lib/perps/chart.ts";

test("Hyperliquid's candles become candles, with the close as anything missing, oldest first, and anything that is not a price is left out", () => {
  const json = [
    { t: 2000, c: "101.5", o: "100" },
    { t: 1000, c: "100" },
    { t: 3000, c: "0" },
    { t: 4000, c: "abc" },
    { t: "5000", c: "102" },
    null,
  ];
  assert.deepEqual(parseCandles(json), [
    { x: 1000, y: 100, o: 100, h: 100, l: 100 },
    { x: 2000, y: 101.5, o: 100, h: 101.5, l: 100 },
  ]);
  assert.deepEqual(parseCandles({ error: "bad" }), []);
});
