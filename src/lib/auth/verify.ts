import { recoverMessageAddress } from "viem";
import { createPublicKey, verify } from "node:crypto";
import { decodeBase58 } from "../base58.ts";

/** The fixed start of an ed25519 public key in the standard (SPKI) wrapping; the 32 key bytes follow it. */
const SPKI_ED25519 = Buffer.from("302a300506032b6570032100", "hex");

/**
 * Whether `signatureBase64` is the signature of `message` by the wallet at `address`. Solana wallets sign messages with ed25519, and an address is the public key, so
 * the check needs nothing but the address. Any malformed input is simply "no".
 */
export function verifyWalletSignature(address: string, message: string, signatureBase64: string): boolean {
  const pub = decodeBase58(address);
  if (!pub || pub.length !== 32) return false;
  const signature = Buffer.from(signatureBase64, "base64");
  if (signature.length !== 64) return false;
  try {
    const key = createPublicKey({ key: Buffer.concat([SPKI_ED25519, Buffer.from(pub)]), format: "der", type: "spki" });
    return verify(null, Buffer.from(message, "utf8"), key, signature);
  } catch {
    return false;
  }
}

/** Whether `signature` (hex) is an EVM wallet's signature of `message` (a personal_sign text message) by the wallet at `address`. Any malformed input is "no". */
export async function verifyEvmSignature(address: string, message: string, signature: string): Promise<boolean> {
  if (!/^0x[0-9a-fA-F]{40}$/.test(address) || !/^0x[0-9a-fA-F]+$/.test(signature)) return false;
  try {
    return (await recoverMessageAddress({ message, signature: signature as `0x${string}` })).toLowerCase() === address.toLowerCase();
  } catch {
    return false;
  }
}
