import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeBase58, encodeBase58 } from "../src/lib/base58.ts";
import { demoTokenKey, fromTokenKey, isDemoChain, marketBytes, marketName, tokenKey } from "../src/lib/paper/book.ts";
import { paperTokenHref } from "../src/lib/paper/link.ts";

const addr = (fill: number) => encodeBase58(new Uint8Array(32).fill(fill));

test("a token key keeps the chain and the address, and reads back as them", () => {
  const address = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
  const key = tokenKey("base", address);
  const bytes = decodeBase58(key)!;
  assert.equal(bytes.length, 32);
  assert.equal(new TextDecoder().decode(bytes.subarray(0, 4)), "base");
  assert.ok(bytes.subarray(4, 12).every((b) => b === 0));
  assert.deepEqual(fromTokenKey(key), { chain: "base", address: address.toLowerCase() });
  // The same address on another chain is another token.
  assert.notEqual(tokenKey("ethereum", address), key);
});

test("a token key refuses what is not an EVM address, and any other key is a Solana mint", () => {
  assert.throws(() => tokenKey("base", "So11111111111111111111111111111111111111112"));
  assert.throws(() => tokenKey("base", "0x1234"));
  assert.deepEqual(fromTokenKey(addr(2)), { chain: "solana", address: addr(2) });
  const solana = new Uint8Array(32);
  solana.set(new TextEncoder().encode("solana"));
  assert.equal(fromTokenKey(encodeBase58(solana)).chain, "solana");
  // A Solana token is kept as its mint.
  assert.equal(demoTokenKey("solana", addr(3)), addr(3));
});

test("the demo account trades Solana and every EVM chain that has prices", () => {
  assert.equal(isDemoChain("solana"), true);
  assert.equal(isDemoChain("ethereum"), true);
  assert.equal(isDemoChain("base"), true);
  assert.equal(isDemoChain("robinhood"), true);
});

test("a market's name fits the program's 32 bytes and reads back", () => {
  assert.equal(marketName(marketBytes("xyz:TSLA")), "xyz:TSLA");
  assert.equal(marketBytes("BTC").length, 32);
  assert.throws(() => marketBytes(""));
  assert.throws(() => marketBytes("x".repeat(33)));
});

test("a demo token link names its chain only off Solana", () => {
  assert.equal(paperTokenHref("Mint1", "buy"), "/demo/token/Mint1?trade=buy");
  assert.equal(paperTokenHref("0xabc", "buy", "base"), "/demo/token/0xabc?chain=base&trade=buy");
  assert.equal(paperTokenHref("0xabc", undefined, "bnb"), "/demo/token/0xabc?chain=bnb");
});
