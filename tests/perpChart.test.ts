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

test("older candles are asked for by an end time just before the oldest one shown, and kept apart from the newest", async () => {
  const { getCandles, CANDLE_SPEC } = await import("../src/lib/perps/chart.ts");
  const bodies: { startTime: number; endTime: number }[] = [];
  const fetcher = (async (_url: string, init?: { body?: string }) => {
    bodies.push(JSON.parse(init?.body ?? "{}").req);
    return { ok: true, json: async () => [{ t: 1, o: "1", h: "1", l: "1", c: "1" }] };
  }) as unknown as typeof fetch;
  const now = 5_000_000_000_000;
  await getCandles("TESTCOIN", "7D", now, fetcher);
  await getCandles("TESTCOIN", "7D", now, fetcher, 4_000_000_000_000);
  assert.equal(bodies[0].endTime, now);
  assert.equal(bodies[1].endTime, 4_000_000_000_000 - 1);
  assert.equal(bodies[1].endTime - bodies[1].startTime, CANDLE_SPEC["7D"].span);
});
