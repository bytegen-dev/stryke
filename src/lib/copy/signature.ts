import { verifyTypedData, type Hex } from "viem";
import { changeTypedData, signerOf, type CopyChange } from "./change.ts";
import type { CopySub } from "./store.ts";

/** How old a signed change may be, in milliseconds. */
export const SIGNATURE_FRESH_MS = 10 * 60_000;

/** Whether `signature` is the wallet's EIP-712 signature of exactly this change, at a recent time. A change that no wallet has to sign is always allowed. */
export async function signatureAllows(change: CopyChange, sub: CopySub | null, nonce: unknown, signature: unknown, now = Date.now()): Promise<boolean> {
  const wallet = signerOf(change, sub);
  if (!wallet) return true;
  if (typeof nonce !== "number" || !Number.isSafeInteger(nonce) || Math.abs(now - nonce) > SIGNATURE_FRESH_MS) return false;
  if (typeof signature !== "string" || !/^0x[0-9a-fA-F]{130}$/.test(signature)) return false;
  const typed = changeTypedData(change, sub, nonce);
  return verifyTypedData({ address: wallet as Hex, ...typed, signature: signature as Hex } as Parameters<typeof verifyTypedData>[0]).catch(() => false);
}
