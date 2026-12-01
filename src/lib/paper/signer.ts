import { createPrivateKey, sign, type KeyObject } from "node:crypto";
import { encodeBase58 } from "../base58.ts";

/** PKCS#8's fixed prefix for an ed25519 private key; the 32-byte seed follows it. */
const PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");

export interface PriceSigner {
  /** The address to give the program as the price signer. */
  address: string;
  /** An ed25519 signature of `message`. */
  sign(message: Uint8Array): Uint8Array;
}

/** A signer from a 32-byte ed25519 seed, as base64. Null when it is not one. */
export function priceSignerFromSeed(seedBase64: string | undefined | null): PriceSigner | null {
  const seed = seedBase64 ? Buffer.from(seedBase64.trim(), "base64") : null;
  if (!seed || seed.length !== 32) return null;
  let privateKey: KeyObject;
  let x: string | undefined;
  try {
    privateKey = createPrivateKey({ key: Buffer.concat([PKCS8_PREFIX, seed]), format: "der", type: "pkcs8" });
    // A private key's JWK carries its public half (x); reading it from there works under Node and bun alike.
    x = privateKey.export({ format: "jwk" }).x;
  } catch {
    return null;
  }
  if (!x) return null;
  return {
    address: encodeBase58(Buffer.from(x, "base64url")),
    sign: (message) => new Uint8Array(sign(null, message, privateKey)),
  };
}

/** The key the server signs prices with: PAPER_PRICE_SIGNER_SEED. Without it, paper trades cannot be priced. Make one with `pnpm paper:key`. */
export function priceSigner(): PriceSigner | null {
  return priceSignerFromSeed(process.env.PAPER_PRICE_SIGNER_SEED);
}
