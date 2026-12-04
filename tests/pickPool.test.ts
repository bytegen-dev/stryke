import assert from "node:assert/strict";
import test from "node:test";
import { pickPool } from "../src/lib/prices/prices.ts";

const pools = (base: string, quote: string) => ({
  data: [{ attributes: { address: "0xpool", volume_usd: { h24: "1000" } }, relationships: { base_token: { data: { id: base } }, quote_token: { data: { id: quote } } } }],
});

test("an EVM token is found on the base side whatever the case of its address (GeckoTerminal writes them in lowercase)", () => {
  const weth = "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2";
  assert.deepEqual(pickPool(pools(`eth_${weth.toLowerCase()}`, "eth_0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48"), weth, "eth"), { address: "0xpool", side: "base" });
  assert.deepEqual(pickPool(pools("eth_0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", `eth_${weth.toLowerCase()}`), weth, "eth"), { address: "0xpool", side: "quote" });
});

test("a Solana mint is matched exactly, since its case matters", () => {
  const mint = "So11111111111111111111111111111111111111112";
  assert.equal(pickPool(pools(`solana_${mint}`, "solana_x"), mint)?.side, "base");
  assert.equal(pickPool(pools(`solana_${mint.toLowerCase()}`, "solana_x"), mint)?.side, "quote");
});
