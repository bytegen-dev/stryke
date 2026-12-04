import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeBase58, encodeBase58 } from "../src/lib/base58.ts";
import { bookFor, fromTokenKey, isUsdChain, tokenKey } from "../src/lib/paper/book.ts";
import { buildQuoteMessage } from "../src/lib/paper/message.ts";
import { paperTokenHref } from "../src/lib/paper/link.ts";
import { PAPER_PROGRAM_ID } from "../src/lib/paper/program.ts";

const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const addr = (fill: number) => encodeBase58(new Uint8Array(32).fill(fill));

// The vector the program's own test pins for a pUSD price (anchor/programs/paper-trading/src/quote.rs, USD_EXPECTED_HEX): the paper SOL one with its own tag.
const USD_VECTOR =
  "7265706c61792d70617065722d7573642d712d7631a8128a2532934bc9b47456932b77ff373c1020d60c59d195f75f63cb0829188901010101010101010101010101010101010101010101010101010101010101010202020202020202020202020202020202020202020202020202020202020202000615cd5b0700000000070000000000000000f1536500000000";

test("a pUSD price is the same bytes the program builds, and differs from a paper SOL one only in its tag", () => {
  const f = { programId: PAPER_PROGRAM_ID, trader: addr(1), mint: addr(2), side: "buy" as const, decimals: 6, priceLamports: 123_456_789n, tradeNumber: 7n, expiresAt: 1_700_000_000n };
  const usd = buildQuoteMessage({ ...f, book: "usd" });
  const sol = buildQuoteMessage(f);
  assert.equal(hex(usd), USD_VECTOR);
  assert.equal(usd.length, sol.length);
  assert.deepEqual(usd.subarray(21), sol.subarray(21));
  assert.notDeepEqual(usd.subarray(0, 21), sol.subarray(0, 21));
});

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

test("a token key refuses what is not an EVM address, and anything but a pUSD chain reads as nothing", () => {
  assert.throws(() => tokenKey("base", "So11111111111111111111111111111111111111112"));
  assert.throws(() => tokenKey("base", "0x1234"));
  assert.equal(fromTokenKey(addr(2)), null);
  assert.equal(fromTokenKey("not base58 0OIl"), null);
  const solana = new Uint8Array(32);
  solana.set(new TextEncoder().encode("solana"));
  assert.equal(fromTokenKey(encodeBase58(solana)), null);
});

test("Solana tokens trade in paper SOL, EVM tokens in pUSD", () => {
  assert.equal(bookFor("solana"), "sol");
  assert.equal(bookFor("base"), "usd");
  assert.equal(isUsdChain("solana"), false);
  assert.equal(isUsdChain("ethereum"), true);
});

test("a paper token link names its chain only off Solana", () => {
  assert.equal(paperTokenHref("Mint1", "buy"), "/paper/token/Mint1?trade=buy");
  assert.equal(paperTokenHref("0xabc", "buy", "base"), "/paper/token/0xabc?chain=base&trade=buy");
  assert.equal(paperTokenHref("0xabc", undefined, "bnb"), "/paper/token/0xabc?chain=bnb");
});
