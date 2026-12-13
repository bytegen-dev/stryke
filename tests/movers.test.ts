import assert from "node:assert/strict";
import { test } from "node:test";
import { moverAsk, moversPath, parseMovers, viewMovers } from "../src/lib/movers/movers.ts";

const MINT = "AejoXuZM4ATs1bv2wk8iKiBUKNoBnxnnS4bzUDPxpump";
const pool = (id: string, extra: Record<string, unknown> = {}) => ({ attributes: { address: id, fdv_usd: "111058.45", reserve_in_usd: "22883.2", pool_created_at: "2026-12-12T21:43:37Z", price_change_percentage: { h1: "-37.02" }, transactions: { h1: { buys: 1680, sells: 1266, buyers: 640, sellers: 608 } }, volume_usd: { h1: "105813.7" }, ...extra }, relationships: { base_token: { data: { id: `solana_${MINT}` } } } });
const included = [{ id: `solana_${MINT}`, attributes: { address: MINT, symbol: "CON<b>‮", name: "Concentric", image_url: "https://assets.geckoterminal.com/x" } }];

test("a tier asks for its size range and liquidity floor", () => {
  const path = moversPath("low", "new");
  for (const part of ["networks=solana", "fdv_usd_min=2000", "fdv_usd_max=15000", "reserve_in_usd_min=3000", "sort=pool_created_at_desc"]) assert.ok(path.includes(part), part);
});

test("rows are one per coin, with the last hour's numbers and a ticker stripped of markup", () => {
  const rows = parseMovers({ data: [pool("a"), pool("b")], included });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].pool, "a");
  assert.equal(rows[0].logo, "https://assets.geckoterminal.com/x");
  assert.equal(rows[0].symbol, "CONb");
  assert.equal(rows[0].buys, 1680);
  assert.equal(rows[0].changePct, -37.02);
  assert.deepEqual(rows[0].changes, { m5: null, h1: -37.02, h6: null, h24: null });
  assert.ok(moverAsk(rows[0]).includes(MINT));
});

test("a pool with no value, no liquidity or no token is left out, and a broken answer gives no rows", () => {
  assert.equal(parseMovers({ data: [pool("a", { fdv_usd: null })], included }).length, 0);
  assert.equal(parseMovers({ data: [pool("a", { reserve_in_usd: "0" })], included }).length, 0);
  assert.equal(parseMovers({ data: [pool("a")], included: [] }).length, 0);
  assert.deepEqual(parseMovers(null), []);
});

test("the cards are narrowed by the hour's move and trade side, then ordered highest first", () => {
  const [base] = parseMovers({ data: [pool("a")], included });
  const rows = [
    { ...base, mint: "up", changePct: 10, volumeUsd: 1, buys: 2, sells: 1 },
    { ...base, mint: "down", changePct: -5, volumeUsd: 9, buys: 1, sells: 2 },
    { ...base, mint: "none", changePct: null, volumeUsd: 5, buys: 3, sells: 1 },
  ];
  const mints = (...a: Parameters<typeof viewMovers> extends [unknown, ...infer R] ? R : never) => viewMovers(rows, ...a).map((m) => m.mint);
  assert.deepEqual(mints("rank", "any", "any"), ["up", "down", "none"]);
  assert.deepEqual(mints("volume", "any", "any"), ["down", "none", "up"]);
  assert.deepEqual(mints("change", "any", "any"), ["up", "down", "none"]);
  assert.deepEqual(mints("rank", "down", "any"), ["down"]);
  assert.deepEqual(mints("rank", "any", "buys"), ["up", "none"]);
  assert.equal(rows[0].mint, "up");
  assert.deepEqual(mints("rank", "any", "any", " concen "), ["up", "down", "none"]);
  assert.deepEqual(mints("rank", "any", "any", "NONE"), ["none"]);
});
