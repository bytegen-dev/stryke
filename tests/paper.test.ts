import assert from "node:assert/strict";
import { createPublicKey, randomBytes, verify } from "node:crypto";
import { test } from "node:test";
import { decodeBase58 } from "../src/lib/base58.ts";
import { buildQuoteMessage, MESSAGE_LENGTH } from "../src/lib/paper/message.ts";
import { decimalsFromMintAccount, priceInLamports } from "../src/lib/paper/price.ts";
import { PAPER_PROGRAM_ID } from "../src/lib/paper/program.ts";
import { priceSignerFromSeed } from "../src/lib/paper/signer.ts";

const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const addr = (fill: number) => {
  // Any 32 bytes make an address: write them in base58 with the same alphabet the app uses.
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let n = BigInt("0x" + Buffer.alloc(32, fill).toString("hex"));
  let s = "";
  while (n > 0n) {
    s = alphabet[Number(n % 58n)] + s;
    n /= 58n;
  }
  return s;
};

// The same vector the program's own test pins (anchor/programs/paper-trading/src/quote.rs), worked out separately in Python from the layout.
const VECTOR =
  "7265706c61792d70617065722d71756f74652d7631a8128a2532934bc9b47456932b77ff373c1020d60c59d195f75f63cb0829188901010101010101010101010101010101010101010101010101010101010101010202020202020202020202020202020202020202020202020202020202020202000615cd5b0700000000070000000000000000f1536500000000";

test("the signed message is the same bytes the program builds", () => {
  const m = buildQuoteMessage({ programId: PAPER_PROGRAM_ID, trader: addr(1), mint: addr(2), side: "buy", decimals: 6, priceLamports: 123_456_789n, tradeNumber: 7n, expiresAt: 1_700_000_000n });
  assert.equal(m.length, MESSAGE_LENGTH);
  assert.equal(hex(m), VECTOR);
});

test("a sell differs from a buy in one byte, so a price for one cannot be used for the other", () => {
  const f = { programId: PAPER_PROGRAM_ID, trader: addr(1), mint: addr(2), decimals: 6, priceLamports: 5n, tradeNumber: 0n, expiresAt: 1n };
  const buy = buildQuoteMessage({ ...f, side: "buy" });
  const sell = buildQuoteMessage({ ...f, side: "sell" });
  const differing = [...buy].flatMap((b, i) => (b === sell[i] ? [] : [i]));
  assert.deepEqual(differing, [21 + 32 * 3]);
});

test("an address that is not one, or decimals that cannot be, are refused", () => {
  const ok = { programId: PAPER_PROGRAM_ID, trader: addr(1), mint: addr(2), side: "buy" as const, decimals: 6, priceLamports: 1n, tradeNumber: 0n, expiresAt: 1n };
  assert.throws(() => buildQuoteMessage({ ...ok, trader: "nope" }), /not an address/);
  assert.throws(() => buildQuoteMessage({ ...ok, mint: "0OIl" }), /not an address/);
  assert.throws(() => buildQuoteMessage({ ...ok, decimals: 19 }), /decimals/);
  assert.throws(() => buildQuoteMessage({ ...ok, decimals: -1 }), /decimals/);
});

test("the server's key signs what the program will verify", () => {
  const seed = randomBytes(32).toString("base64");
  const signer = priceSignerFromSeed(seed);
  assert.ok(signer);
  const key = decodeBase58(signer.address);
  assert.equal(key?.length, 32);
  const message = buildQuoteMessage({ programId: PAPER_PROGRAM_ID, trader: addr(1), mint: addr(2), side: "sell", decimals: 9, priceLamports: 42n, tradeNumber: 3n, expiresAt: 99n });
  const signature = signer.sign(message);
  assert.equal(signature.length, 64);
  const publicKey = createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(key!)]), format: "der", type: "spki" });
  assert.equal(verify(null, message, publicKey, signature), true);
  const other = Uint8Array.from(message);
  other[other.length - 1] ^= 1;
  assert.equal(verify(null, other, publicKey, signature), false);
});

test("the same seed is always the same signer, and a bad seed is no signer", () => {
  const seed = Buffer.alloc(32, 9).toString("base64");
  assert.equal(priceSignerFromSeed(seed)?.address, priceSignerFromSeed(seed)?.address);
  for (const bad of [undefined, null, "", "not base64 at all!", Buffer.alloc(31).toString("base64"), Buffer.alloc(33).toString("base64")]) assert.equal(priceSignerFromSeed(bad), null, String(bad));
});

test("a token's price in SOL is its dollar price over SOL's, in lamports", () => {
  assert.equal(priceInLamports(150, 150), 1_000_000_000n); // worth one SOL
  assert.equal(priceInLamports(0.000_3, 150), 2_000n);
  assert.equal(priceInLamports(300, 150), 2_000_000_000n);
});

test("a price that is missing, not a number, or worth under a lamport is no price", () => {
  for (const [token, sol] of [[null, 150], [1, null], [undefined, undefined], [0, 150], [1, 0], [-1, 150], [NaN, 150], [1, Infinity], [1e-20, 150]] as const) assert.equal(priceInLamports(token, sol), null, `${token} ${sol}`);
});

test("decimals come from the mint account, and anything else is not a mint", () => {
  const mint = Buffer.alloc(82);
  mint[44] = 6;
  assert.equal(decimalsFromMintAccount(mint.toString("base64")), 6);
  assert.equal(decimalsFromMintAccount(Buffer.alloc(81).toString("base64")), null);
  mint[44] = 19;
  assert.equal(decimalsFromMintAccount(mint.toString("base64")), null);
  assert.equal(decimalsFromMintAccount(null), null);
  assert.equal(decimalsFromMintAccount(""), null);
});
