import assert from "node:assert/strict";
import test from "node:test";
import { GhostError, ghostEnabled, prepareSponsored, submitSponsored } from "../src/lib/ghost/relayer.ts";
import { toBaseUnits } from "../src/lib/wallet/units.ts";

const realFetch = globalThis.fetch;
const mock = (status: number, body: unknown, seen?: { url?: string; body?: Record<string, unknown> }) => {
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    if (seen) {
      seen.url = String(url);
      seen.body = JSON.parse(String(init?.body));
    }
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
};

test("fees are only covered when a note is set", () => {
  delete process.env.GHOST_GAS_NOTE;
  assert.equal(ghostEnabled(), false);
  process.env.GHOST_GAS_NOTE = "ghost-gas:v1:secret:commitment:1000000";
  assert.equal(ghostEnabled(), true);
});

test("prepare sends the note with the transfer, and returns only the transaction", async () => {
  process.env.GHOST_GAS_NOTE = "ghost-gas:v1:secret:commitment:1000000";
  const seen: { url?: string; body?: Record<string, unknown> } = {};
  mock(200, { transaction: "AAAA", feePayer: "x", creditFeeRaw: "50000" }, seen);
  const out = await prepareSponsored({ from: "a", to: "b", mint: "m", amount: "1000000" });
  assert.deepEqual(out, { transaction: "AAAA" });
  assert.equal(seen.url, "https://gas.ghostlabshq.xyz/v1/gas/prepare");
  assert.equal(seen.body?.gasNote, "ghost-gas:v1:secret:commitment:1000000");
  globalThis.fetch = realFetch;
});

test("submit returns the signature", async () => {
  process.env.GHOST_GAS_NOTE = "n";
  mock(200, { signature: "sig", creditRemaining: "1" });
  assert.deepEqual(await submitSponsored("AAAA"), { signature: "sig" });
  globalThis.fetch = realFetch;
});

test("running out of credit is not described to the person, and a rate limit is", async () => {
  process.env.GHOST_GAS_NOTE = "n";
  mock(402, { error: "insufficient credit" });
  await assert.rejects(prepareSponsored({ from: "a", to: "b", mint: "m", amount: "1" }), (e: unknown) => e instanceof GhostError && e.status === 503 && !/credit/i.test(e.message));
  mock(429, { error: "slow down", retryAfterSec: 600 });
  await assert.rejects(prepareSponsored({ from: "a", to: "b", mint: "m", amount: "1" }), (e: unknown) => e instanceof GhostError && e.status === 429 && /10 minutes/.test(e.message));
  globalThis.fetch = realFetch;
});

test("amounts become whole smallest units without rounding", () => {
  assert.equal(toBaseUnits("1", 6), "1000000");
  assert.equal(toBaseUnits("0.1", 6), "100000");
  assert.equal(toBaseUnits("12.345678", 6), "12345678");
  assert.equal(toBaseUnits(".5", 6), "500000");
  assert.equal(toBaseUnits("0.0000001", 6), null);
  assert.equal(toBaseUnits("0", 6), null);
  assert.equal(toBaseUnits("abc", 6), null);
  assert.equal(toBaseUnits("", 6), null);
});
