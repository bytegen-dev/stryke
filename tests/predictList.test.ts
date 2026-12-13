import assert from "node:assert/strict";
import test from "node:test";
import { fromLiveEvents } from "../src/lib/server/predict.ts";
import type { LiveEvent } from "../src/lib/predict/live.ts";
import { POLY_ID_BASE } from "../src/lib/predict/markets.ts";

const now = 1_800_000_000;
const market = (id: string, title: string) => ({ id, title, yes: 0.3, no: 0.72, volume: 10 });
const event = (markets: LiveEvent["markets"]): LiveEvent => ({ id: "POLY-1", title: "Who wins?", category: "politics", provider: "polymarket", image: null, close: now + 86_400, volume: 20, markets: markets.slice(0, 4), all: markets, marketCount: markets.length });

test("the demo lists every Polymarket question of a live event, under its own number", () => {
  const list = fromLiveEvents([event([market("POLY-5", "A"), market("POLY-6", "B"), market("KXFED-26", "C"), market("POLY-7759668-0", "Up")])], now);
  assert.deepEqual(list.map((m) => m.id), [String(POLY_ID_BASE + 5n), String(POLY_ID_BASE + 6n)]);
  assert.equal(list[0].question, "Who wins?: A");
  assert.equal(list[0].ask, 0.3);
  assert.equal(list[0].bid, 1 - 0.72);
  assert.deepEqual(list[0].group, { id: "POLY-1", title: "Who wins?", option: "A" });
});

test("a question ending within the hour is not listed", () => {
  assert.deepEqual(fromLiveEvents([{ ...event([market("POLY-5", "A")]), close: now + 600 }], now), []);
});

test("an Up or Down round is one question, priced for both sides", () => {
  const round = { ...event([{ id: "POLY-77-0", title: "Up", yes: 0.6, no: 0.45, volume: 1 }, { id: "POLY-77-1", title: "Down", yes: 0.45, no: 0.6, volume: 1 }]), title: "Bitcoin Up or Down", close: now + 600 };
  const [m, ...rest] = fromLiveEvents([round], now);
  assert.equal(rest.length, 0);
  assert.equal(m.id, String(POLY_ID_BASE + 77n));
  assert.equal(m.upDown, true);
  assert.equal(m.ask, 0.6);
  assert.equal(m.bid, 1 - 0.45);
  assert.deepEqual(fromLiveEvents([{ ...round, close: now + 30 }], now), []);
});
