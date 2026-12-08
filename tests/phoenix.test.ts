import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePhoenix } from "../src/lib/perps/phoenix.ts";

const stats = { markets: [
  { symbol: "SOL", mark_price: 80, oracle_price: 80.1, prev_day_mark_price: 78, open_interest: 1000, day_volume_usd: 5000, current_funding_rate: 0.0001 },
  { symbol: "OLD", mark_price: 1, open_interest: 1 },
  { symbol: "NOPX", mark_price: 0 },
] };
const configs = [
  { symbol: "SOL", marketStatus: "active", baseLotsDecimals: 2, takerFee: 0.00035, leverageTiers: [{ maxLeverage: 20 }, { maxLeverage: 5 }] },
  { symbol: "OLD", marketStatus: "closed", baseLotsDecimals: 2, leverageTiers: [] },
  { symbol: "NOPX", marketStatus: "active", baseLotsDecimals: 2, leverageTiers: [] },
];

test("only active markets with a price are kept, with their numbers", () => {
  const m = parsePhoenix(stats, configs);
  assert.equal(m.length, 1);
  assert.equal(m[0].name, "SOL");
  assert.equal(m[0].maxLeverage, 20);
  assert.equal(m[0].openInterestUsd, 80_000);
  assert.equal(m[0].takerFee, 0.00035);
  assert.equal(m[0].dex, "phoenix");
});

test("a wrong shape gives no markets", () => {
  assert.deepEqual(parsePhoenix(null, null), []);
  assert.deepEqual(parsePhoenix({ markets: [] }, {}), []);
});

import { signPerpPrice } from "../src/lib/paper/perpPrice.ts";
import { priceSignerFromSeed } from "../src/lib/paper/signer.ts";
import { prefixed } from "../src/lib/perps/venues.ts";

test("a Phoenix market is signed under its chain name with Phoenix's fee", () => {
  const signer = priceSignerFromSeed(Buffer.alloc(32, 7).toString("base64"))!;
  const [m] = prefixed("phoenix", parsePhoenix(stats, configs));
  assert.equal(m.name, "phx:SOL");
  const signed = signPerpPrice({ market: m, action: "open-long", trader: signer.address, number: 0n, signer });
  assert.ok(signed);
  assert.equal(signed.feePpm, 350);
  assert.equal(signed.maxLeverage, 20);
});
