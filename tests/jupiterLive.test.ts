import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { address, getAddressEncoder } from "@solana/kit";
import { buildClose, buildOpen, CUSTODY, JLP_POOL, limitPrice, parsePosition, positionAddress, unrealizedUsd } from "../src/lib/perps/jupiterLive.ts";

const owner = address("11111111111111111111111111111112");

test("a position address is the same for the same wallet, market and side, and differs by side", async () => {
  const a = await positionAddress(owner, "SOL", "long");
  assert.equal(a, await positionAddress(owner, "SOL", "long"));
  assert.notEqual(a, await positionAddress(owner, "SOL", "short"));
  assert.notEqual(a, await positionAddress(owner, "ETH", "long"));
});

test("an open order carries the size, the margin and the side in the order the program reads them", async () => {
  const { instructions } = await buildOpen({ owner, market: "SOL", side: "short", marginUsd: 100, leverage: 5, price: 150, slippage: 0.01, counter: 7n });
  const ix = instructions[1];
  const d = Buffer.from(ix.data as Uint8Array);
  assert.deepEqual([...d.subarray(0, 8)], [...createHash("sha256").update("global:create_increase_position_market_request").digest().subarray(0, 8)]);
  assert.equal(d.readBigUInt64LE(8), 500_000_000n);
  assert.equal(d.readBigUInt64LE(16), 100_000_000n);
  assert.equal(d[24], 2);
  assert.equal(d.readBigUInt64LE(25), 148_500_000n);
  assert.equal(d[33], 0); // a short needs no swap
  assert.equal(d.readBigUInt64LE(34), 7n);
  assert.equal(ix.accounts?.length, 16);
});

test("a long paid in USDC asks for a least amount of the market's token", async () => {
  const { instructions } = await buildOpen({ owner, market: "SOL", side: "long", marginUsd: 150, leverage: 2, price: 150, slippage: 0.01, counter: 1n });
  const d = Buffer.from(instructions[1].data as Uint8Array);
  assert.equal(d[33], 1);
  assert.equal(d.readBigUInt64LE(34), BigInt(Math.floor(0.99 * 10 ** 9)));
});

test("a close names the whole position", async () => {
  const { instructions } = await buildClose({ owner, market: "BTC", side: "long", sizeUsd: 1_000_000_000n, price: 90000, slippage: 0.01, counter: 3n });
  const d = Buffer.from(instructions[1].data as Uint8Array);
  assert.equal(d.readBigUInt64LE(16), 1_000_000_000n);
  assert.deepEqual([...d.subarray(33, 35)], [1, 1]);
});

test("the worst price allowed goes the safe way for each order", () => {
  assert.equal(limitPrice(100, "long", true, 0.01), 101_000_000n);
  assert.equal(limitPrice(100, "short", true, 0.01), 99_000_000n);
  assert.equal(limitPrice(100, "long", false, 0.01), 99_000_000n);
  assert.equal(limitPrice(100, "short", false, 0.01), 101_000_000n);
});

test("a position's bytes are read into a position, and other accounts are refused", async () => {
  const b = Buffer.alloc(218);
  createHash("sha256").update("account:Position").digest().copy(b, 0, 0, 8);
  const key = (at: number, a: string) => Buffer.from(getAddressEncoder().encode(address(a))).copy(b, at);
  key(8, owner);
  key(40, JLP_POOL);
  key(72, CUSTODY.SOL.custody);
  key(104, CUSTODY.USDC.custody);
  b[152] = 2;
  b.writeBigUInt64LE(150_000_000n, 153);
  b.writeBigUInt64LE(500_000_000n, 161);
  b.writeBigUInt64LE(100_000_000n, 169);
  const p = parsePosition(await positionAddress(owner, "SOL", "short"), b);
  assert.equal(p?.market, "SOL");
  assert.equal(p?.side, "short");
  assert.equal(p?.entryPx, 150);
  assert.equal(p?.sizeUsd, 500);
  assert.equal(p?.collateralUsd, 100);
  assert.equal(parsePosition(owner, new Uint8Array(218)), null);
});

test("profit follows the price for a long and against it for a short", () => {
  assert.equal(unrealizedUsd({ side: "long", entryPx: 100, sizeUsd: 1000 }, 110), 100);
  assert.equal(unrealizedUsd({ side: "short", entryPx: 100, sizeUsd: 1000 }, 110), -100);
});
