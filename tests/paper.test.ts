import assert from "node:assert/strict";
import { createPublicKey, randomBytes, verify } from "node:crypto";
import { test } from "node:test";
import { decodeBase58 } from "../src/lib/base58.ts";
import { buildPerpMessage, buildPredictMessage, buildResultMessage, buildSpotMessage, PERP_MESSAGE_LENGTH, SPOT_MESSAGE_LENGTH } from "../src/lib/paper/message.ts";
import { decimalsFromMintAccount, priceUnits } from "../src/lib/paper/price.ts";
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

// The vectors the program's own tests pin (anchor/programs/paper-trading/src/quote.rs, SPOT_EXPECTED_HEX and PERP_EXPECTED_HEX).
const SPOT_VECTOR =
  "737472796b652d64656d6f2d73706f742d7631a8128a2532934bc9b47456932b77ff373c1020d60c59d195f75f63cb08291889010101010101010101010101010101010101010101010101010101010101010102020202020202020202020202020202020202020202020202020202020202020006081a99be1c000000070000000000000000f1536500000000";
const PERP_VECTOR =
  "737472796b652d64656d6f2d706572702d7631a8128a2532934bc9b47456932b77ff373c1020d60c59d195f75f63cb08291889010101010101010101010101010101010101010101010101010101010101010142544300000000000000000000000000000000000000000000000000000000000100008a5d784563010060170f603c630100c0a4c047336301e04341ffffffffff2805c2010000070000000000000000f1536500000000";

const spot = { programId: PAPER_PROGRAM_ID, trader: addr(1), token: addr(2), side: "buy" as const, decimals: 6, price: 123_456_789_000n, tradeNumber: 7n, expiresAt: 1_700_000_000n };
const perp = { programId: PAPER_PROGRAM_ID, trader: addr(1), market: "BTC", action: "open-long" as const, fillPx: 100_000_000_000_000_000n, markPx: 99_990_000_000_000_000n, oraclePx: 99_980_000_000_000_000n, fundingHourly: -12_500_000n, maxLeverage: 40, szDecimals: 5, feePpm: 450, number: 7n, expiresAt: 1_700_000_000n };

test("a spot price is the same bytes the program builds", () => {
  const m = buildSpotMessage(spot);
  assert.equal(m.length, SPOT_MESSAGE_LENGTH);
  assert.equal(hex(m), SPOT_VECTOR);
});

test("a perps price is the same bytes the program builds", () => {
  const m = buildPerpMessage(perp);
  assert.equal(m.length, PERP_MESSAGE_LENGTH);
  assert.equal(hex(m), PERP_VECTOR);
});

test("a sell differs from a buy in one byte, and a perps price for one action cannot be used for another", () => {
  const buy = buildSpotMessage(spot);
  const sell = buildSpotMessage({ ...spot, side: "sell" });
  const differing = [...buy].flatMap((b, i) => (b === sell[i] ? [] : [i]));
  assert.deepEqual(differing, [19 + 32 * 3]);
  for (const action of ["open-short", "close", "settle"] as const) assert.notEqual(hex(buildPerpMessage({ ...perp, action })), PERP_VECTOR, action);
});

test("an address that is not one, or decimals that cannot be, are refused", () => {
  assert.throws(() => buildSpotMessage({ ...spot, trader: "nope" }), /not an address/);
  assert.throws(() => buildSpotMessage({ ...spot, token: "0OIl" }), /not an address/);
  assert.throws(() => buildSpotMessage({ ...spot, decimals: 19 }), /decimals/);
  assert.throws(() => buildSpotMessage({ ...spot, decimals: -1 }), /decimals/);
});

test("the server's key signs what the program will verify", () => {
  const seed = randomBytes(32).toString("base64");
  const signer = priceSignerFromSeed(seed);
  assert.ok(signer);
  const key = decodeBase58(signer.address);
  assert.equal(key?.length, 32);
  const message = buildSpotMessage({ ...spot, side: "sell", decimals: 9, price: 42n, tradeNumber: 3n, expiresAt: 99n });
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

test("a dollar price keeps 12 decimals, so even a very cheap token has a price", () => {
  assert.equal(priceUnits(150), 150_000_000_000_000n);
  assert.equal(priceUnits(0.000_000_01), 10_000n);
});

test("a price that is missing, not a number, or too small to write is no price", () => {
  for (const v of [null, undefined, 0, -1, NaN, Infinity, 1e-20]) assert.equal(priceUnits(v), null, String(v));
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

// ---- the trade's maths, as the program does it ----

test("a buy's cost rounds up and a sell's proceeds round down", async () => {
  const { buyCost, sellProceeds, tokensForSpend } = await import("../src/lib/paper/trade.ts");
  // Two whole tokens (6 decimals) at $0.50 cost $1.
  assert.equal(buyCost(2_000_000n, 500_000_000_000n, 6), 1_000_000n);
  assert.equal(buyCost(1n, 1n, 6), 1n); // a sliver of a cent costs a millionth of a dollar
  assert.equal(sellProceeds(1n, 1n, 6), 0n);
  assert.equal(sellProceeds(15n, 4_000_000_000_000n, 0), 60_000_000n); // 15 tokens at $4
  // What a spend buys never costs more than the spend.
  for (const [spend, price, decimals] of [[1_000_000_000n, 3n, 6], [7n, 5n, 0], [123_456_789n, 987_654_321_000n, 9]] as const) {
    const amount = tokensForSpend(spend, price, decimals);
    assert.ok(buyCost(amount, price, decimals) <= spend, `${spend} ${price} ${decimals}`);
    assert.ok(buyCost(amount + 1n, price, decimals) > spend, `one more would cost over ${spend}`);
  }
  assert.equal(tokensForSpend(5n, 0n, 6), 0n);
});

test("a typed amount becomes the smallest unit exactly, and anything else is refused", async () => {
  const { wholeToRaw, rawToWhole } = await import("../src/lib/paper/trade.ts");
  assert.equal(wholeToRaw("1.5", 6), 1_500_000n);
  assert.equal(wholeToRaw("0.000001", 6), 1n);
  assert.equal(wholeToRaw(" 2 ", 0), 2n);
  assert.equal(wholeToRaw(".5", 1), 5n);
  for (const bad of ["", ".", "0", "0.0", "-1", "1e3", "abc", "1.1234567", "1,5"]) assert.equal(wholeToRaw(bad, 6), null, bad);
  assert.equal(rawToWhole(1_500_000n, 6), 1.5);
});

test("each holding is an open position in dollars, valued at today's price", async () => {
  const { paperPositions } = await import("../src/lib/paper/positions.ts");
  const holdings = [
    { mint: "A", chain: "solana" as const, amount: 20_000_000n, cost: 4_000_000n, openedAt: 100, decimals: 6 },
    { mint: "0xb", chain: "base" as const, amount: 5n, cost: 500_000n, openedAt: 50, decimals: 0 },
  ];
  const [a, b] = paperPositions(holdings, (m) => (m === "A" ? 0.3 : null));
  assert.deepEqual([a.mint, a.tokens, a.cost, a.openedAt, a.value], ["A", 20, 4, 100, 6]);
  assert.equal(a.gainPct, 50);
  assert.equal(a.unit, "USD");
  assert.deepEqual([b.mint, b.tokens, b.cost, b.value, b.gainPct], ["0xb", 5, 0.5, null, null]);
});

test("the instruction that carries the signature points only at itself", async () => {
  const { ed25519Instruction } = await import("../src/lib/paper/ed25519.ts");
  const signer = priceSignerFromSeed(Buffer.alloc(32, 5).toString("base64"))!;
  const message = buildSpotMessage({ ...spot, price: 1n, tradeNumber: 0n, expiresAt: 1n });
  const signature = signer.sign(message);
  const ix = ed25519Instruction({ signer: signer.address, signature, message });
  assert.equal(ix.programAddress, "Ed25519SigVerify111111111111111111111111111");
  const data = ix.data!;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  assert.equal(data[0], 1);
  const [sigAt, sigIx, keyAt, keyIx, msgAt, msgLen, msgIx] = [2, 4, 6, 8, 10, 12, 14].map((o) => view.getUint16(o, true));
  assert.deepEqual([sigIx, keyIx, msgIx], [0xffff, 0xffff, 0xffff]);
  assert.equal(hex(data.slice(keyAt, keyAt + 32)), hex(decodeBase58(signer.address)!));
  assert.equal(hex(data.slice(sigAt, sigAt + 64)), hex(signature));
  assert.equal(hex(data.slice(msgAt, msgAt + msgLen)), hex(message));
  assert.throws(() => ed25519Instruction({ signer: signer.address, signature: signature.slice(1), message }), /couldn't be used/);
});

test("a token's price in SOL is written out, never in exponent form", async () => {
  const { fmtPrice } = await import("../src/lib/paper/format.ts");
  assert.equal(fmtPrice(2.9e-8), "0.000000029");
  assert.equal(fmtPrice(0.000123456), "0.000123");
  assert.equal(fmtPrice(0.5), "0.5");
  assert.equal(fmtPrice(1234.56789), "1,234.5679");
  assert.equal(fmtPrice(0), "0");
  assert.equal(fmtPrice(NaN), "0");
  for (const tiny of [1e-9, 3.3e-12, 7.77e-15]) assert.doesNotMatch(fmtPrice(tiny), /e/i, String(tiny));
});

// The same vector the program's own test pins (anchor/programs/paper-trading/src/quote.rs), worked out separately in Python from the layout.
const CLAIM_VECTOR = "7265706c61792d70617065722d636c61696d2d7631a8128a2532934bc9b47456932b77ff373c1020d60c59d195f75f63cb08291889010101010101010101010101010101010101010101010101010101010101010100f1536500000000";

test("the claim approval is the same bytes the program builds, and is not shaped like a trade's price", async () => {
  const { buildClaimMessage, CLAIM_MESSAGE_LENGTH } = await import("../src/lib/paper/message.ts");
  const m = buildClaimMessage({ programId: PAPER_PROGRAM_ID, trader: addr(1), expiresAt: 1_700_000_000n });
  assert.equal(m.length, CLAIM_MESSAGE_LENGTH);
  assert.equal(hex(m), CLAIM_VECTOR);
  assert.notEqual(CLAIM_MESSAGE_LENGTH, SPOT_MESSAGE_LENGTH);
  assert.throws(() => buildClaimMessage({ programId: PAPER_PROGRAM_ID, trader: "nope", expiresAt: 1n }), /not an address/);
});

import { forgetDecimals, mainnetDecimals } from "../src/lib/paper/mint.ts";

/** A mint account's data in base64 with `decimals` at byte 44 (82 bytes long, as a token mint is). */
const mintData = (decimals: number) => {
  const b = new Uint8Array(82);
  b[44] = decimals;
  return Buffer.from(b).toString("base64");
};
const reply = (status: number, data?: string) => new Response(JSON.stringify({ result: { value: data ? { data: [data, "base64"] } : null } }), { status });

test("a token's decimals are read from the key's RPC, kept, and read from the public RPC when the key is refused", async () => {
  forgetDecimals();
  process.env.HELIUS_API_KEY = "test-key";
  const urls: string[] = [];
  const refusing = (async (url: string | URL | Request) => {
    urls.push(String(url));
    return String(url).includes("helius") ? reply(429) : reply(200, mintData(6));
  }) as unknown as typeof fetch;
  assert.equal(await mainnetDecimals("MintA", refusing), 6);
  assert.equal(urls.length, 2); // the key's RPC refused (429), the public one answered
  assert.equal(await mainnetDecimals("MintA", refusing), 6);
  assert.equal(urls.length, 2); // kept: no new request
  const down = (async () => reply(500)) as unknown as typeof fetch;
  await assert.rejects(() => mainnetDecimals("MintB", down)); // both refused: an error, not a wrong number
  assert.equal(await mainnetDecimals("MintC", (async () => reply(200)) as unknown as typeof fetch), null); // no such account
  delete process.env.HELIUS_API_KEY;
  forgetDecimals();
});

test("a prediction price and a result are the same bytes the program builds", () => {
  const m = buildPredictMessage({ programId: PAPER_PROGRAM_ID, trader: addr(1), market: 1_000_561_261n, side: "no", action: "sell", price: 420_000n, tradeNumber: 7n, expiresAt: 1_700_000_000n });
  assert.equal(hex(m), "737472796b652d64656d6f2d707265646963742d7631a8128a2532934bc9b47456932b77ff373c1020d60c59d195f75f63cb0829188901010101010101010101010101010101010101010101010101010101010101016d5aa33b000000000101a068060000000000070000000000000000f1536500000000");
  const r = buildResultMessage({ programId: PAPER_PROGRAM_ID, trader: addr(1), market: 1_000_561_261n, outcome: "void", expiresAt: 1_700_000_000n });
  assert.equal(hex(r), "737472796b652d64656d6f2d726573756c742d7631a8128a2532934bc9b47456932b77ff373c1020d60c59d195f75f63cb0829188901010101010101010101010101010101010101010101010101010101010101016d5aa33b000000000200f1536500000000");
});
