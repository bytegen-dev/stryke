import type { AccountStore } from "../accounts/store.ts";
import { checkChallenge, type Purpose } from "../auth/challenge.ts";
import { verifyEvmSignature, verifyWalletSignature } from "../auth/verify.ts";

/**
 * Proof that the person controls a wallet they want to watch: the wallet signs a message this server issued for watching (never one for signing in, and the other way
 * round), the signature is checked against the address in the message, and the message works once. It is how a wallet gets watched without strangers watching
 * wallets that are not theirs, and without anyone creating watches at will.
 */

export interface ProofDeps {
  accounts: AccountStore;
  secret: string;
  domain: string;
  /** Seconds since 1970. */
  now: number;
}

export type Proof = { ok: true; wallet: string } | { ok: false; status: 400 | 401; error: string };

/** `purpose` is what the message was issued for: a message for one purpose is refused for any other. */
export async function proveWallet(input: { message?: unknown; signature?: unknown }, deps: ProofDeps, purpose: Purpose = "watch"): Promise<Proof> {
  if (typeof input.message !== "string" || typeof input.signature !== "string") return { ok: false, status: 400, error: "Prove you control that wallet: send the message and the signature." };
  const checked = checkChallenge(input.message, { domain: deps.domain, secret: deps.secret, now: deps.now, purpose });
  if (!checked.ok) return { ok: false, status: 400, error: checked.reason === "expired" ? "That took too long. Try again." : "That message isn't valid. Try again." };
  // An EVM wallet (0x…) proves itself for watching only; every other purpose is for Solana wallets.
  const evm = checked.address.startsWith("0x");
  if (evm && purpose !== "watch") return { ok: false, status: 400, error: "That message isn't valid. Try again." };
  const good = evm ? await verifyEvmSignature(checked.address, input.message, input.signature) : verifyWalletSignature(checked.address, input.message, input.signature);
  if (!good) return { ok: false, status: 401, error: "That signature doesn't match the wallet." };
  // Only now is the nonce used up, so a signature that did not pass cannot burn someone else's message.
  if (!(await deps.accounts.consumeNonce(checked.nonce, checked.expiresAt))) return { ok: false, status: 400, error: "That was already used. Try again." };
  return { ok: true, wallet: checked.address };
}
