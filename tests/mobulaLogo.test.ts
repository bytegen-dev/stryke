import assert from "node:assert/strict";
import { test } from "node:test";
import { buildTokenInfo, mobulaLogo } from "../src/lib/tokens/info.ts";

const A = "0xFB637553b4bd25632d58f45553b8cCE4d2D37777";

test("an EVM token gets Mobula's picture by chain number and lowercase address", () => {
  assert.equal(mobulaLogo("bsc", A), `https://metadata.mobula.io/assets/logos/evm_56_${A.toLowerCase()}.webp`);
});

test("Solana, an unknown chain and a bad address get none", () => {
  assert.equal(mobulaLogo("solana", "So11111111111111111111111111111111111111112"), null);
  assert.equal(mobulaLogo("nowhere", A), null);
  assert.equal(mobulaLogo("bsc", "0x12"), null);
});

test("the pools' own picture wins over Mobula's", () => {
  const pair = { chainId: "bsc", baseToken: { address: A, symbol: "T" }, priceUsd: "1", liquidity: { usd: 1 } };
  assert.match(buildTokenInfo([pair], A, "bsc")!.logo!, /mobula/);
  assert.equal(buildTokenInfo([{ ...pair, info: { imageUrl: "https://x.test/a.png" } }], A, "bsc")!.logo, "https://x.test/a.png");
});
