import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBriefs } from "../src/lib/tokens/batch.ts";
import type { DexPair } from "../src/lib/tokens/info.ts";
import { entryPriceUsd, marketCapAt } from "../src/lib/watch/entry.ts";

const A = "CoinA1111111111111111111111111111111111111";
const B = "CoinB1111111111111111111111111111111111111";
const pair = (mint: string, symbol: string, priceUsd: string, marketCap: number): DexPair => ({ chainId: "solana", baseToken: { address: mint, name: `${symbol} coin`, symbol }, priceUsd, marketCap, liquidity: { usd: 1000 } });

test("briefs are made for the tokens that have a pool, and the rest are left out", () => {
  const briefs = buildBriefs([pair(A, "AAA", "0.5", 500_000)], [A, B]);
  assert.deepEqual(Object.keys(briefs), [A]);
  assert.equal(briefs[A].symbol, "AAA");
  assert.equal(briefs[A].priceUsd, 0.5);
  assert.equal(briefs[A].marketCap, 500_000);
  assert.equal(briefs[A].liquidityUsd, 1000);
  assert.equal(briefs[A].pool, null);
});

test("the entry price is what was paid per token, in dollars", () => {
  assert.equal(entryPriceUsd(2, 1000, 100), 0.2); // 2 SOL for 1000 tokens at 100 dollars a SOL
  assert.equal(entryPriceUsd(0, 1000, 100), null); // received free
  assert.equal(entryPriceUsd(2, 1000, null), null); // no SOL price yet
});

test("the market cap at a price scales today's cap by the price", () => {
  const brief = { priceUsd: 0.5, marketCap: 500_000 };
  assert.equal(marketCapAt(0.25, brief), 250_000);
  assert.equal(marketCapAt(null, brief), null);
  assert.equal(marketCapAt(0.25, undefined), null);
  assert.equal(marketCapAt(0.25, { priceUsd: null, marketCap: 500_000 }), null);
});

import { briefsFromAssets } from "../src/lib/tokens/metadata.ts";

test("a token with no pool gets its name, ticker and picture from its own metadata", () => {
  const briefs = briefsFromAssets([
    { id: A, content: { metadata: { name: "  Dead  coin ", symbol: "DEAD" }, links: { image: "https://example.com/a.png" } } },
    { id: B, content: { metadata: { name: "", symbol: "" } } },
    null,
  ]);
  assert.deepEqual(Object.keys(briefs), [A]);
  assert.equal(briefs[A].name, "Dead coin");
  assert.equal(briefs[A].symbol, "DEAD");
  assert.equal(briefs[A].logo, "https://example.com/a.png");
  assert.equal(briefs[A].priceUsd, null);
});

import { quotesFromPairs } from "../src/lib/tokens/quotes.ts";

test("a quote is the deepest pool's price, and a pool with no real liquidity is not a price", () => {
  const live: DexPair = { ...pair(A, "AAA", "0.5", 500_000), liquidity: { usd: 5000 } };
  const dead: DexPair = { ...pair(B, "BBB", "0.001", 100), liquidity: { usd: 3 } };
  const q = quotesFromPairs([live, dead], [A, B]);
  assert.equal(q.get(A), 0.5);
  assert.equal(q.has(B), false);
});

import { imageCandidates, readMetadataJson, webUrl } from "../src/lib/tokens/metadata.ts";

const CID = "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi";

test("token pictures given as ipfs or arweave addresses are loaded through a gateway, and anything else unsafe is refused", () => {
  assert.equal(webUrl("https://example.com/a.png"), "https://example.com/a.png");
  assert.equal(webUrl(`ipfs://${CID}/1.png`), `https://ipfs.io/ipfs/${CID}/1.png`);
  assert.equal(webUrl(`ipfs://ipfs/${CID}`), `https://ipfs.io/ipfs/${CID}`);
  assert.equal(webUrl("ar://abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG"), "https://arweave.net/abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG");
  for (const bad of ["http://example.com/a.png", "javascript:alert(1)", "data:image/png;base64,AAAA", "ipfs://x", "", null, 5]) assert.equal(webUrl(bad), null, String(bad));
});

test("a token's pictures are listed best first, without repeats, with the gateway ones usable", () => {
  const list = imageCandidates({ content: { links: { image: `ipfs://${CID}` }, files: [{ uri: `ipfs://${CID}`, cdn_uri: "https://cdn.helius-rpc.com/x.png" }, { uri: "https://example.com/b.png" }] } });
  assert.deepEqual(list, [`https://ipfs.io/ipfs/${CID}`, "https://cdn.helius-rpc.com/x.png", "https://example.com/b.png"]);
  assert.deepEqual(imageCandidates(null), []);
  const brief = briefsFromAssets([{ id: A, content: { metadata: { name: "Coin", symbol: "C" }, links: { image: `ipfs://${CID}` }, files: [{ cdn_uri: "https://cdn.helius-rpc.com/x.png" }] } }])[A];
  assert.equal(brief.logo, `https://ipfs.io/ipfs/${CID}`);
  assert.deepEqual(brief.altLogos, ["https://cdn.helius-rpc.com/x.png"]);
});

test("a token's metadata file gives a name, ticker and picture, and nothing odd gets through", () => {
  assert.deepEqual(readMetadataJson({ name: " Odd  Coin ", symbol: "ODD", image: `ipfs://${CID}` }), { name: "Odd Coin", symbol: "ODD", image: `https://ipfs.io/ipfs/${CID}` });
  assert.equal(readMetadataJson({ properties: { files: [{ uri: "https://example.com/p.png" }] } }).image, "https://example.com/p.png");
  assert.deepEqual(readMetadataJson("nope"), { name: "", symbol: "", image: null });
  assert.equal(readMetadataJson({ image: "http://insecure.example/a.png" }).image, null);
});
