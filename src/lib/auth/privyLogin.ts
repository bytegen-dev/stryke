import type { Account, AccountStore, IdentityProvider } from "../accounts/store.ts";
import { checkChallenge } from "./challenge.ts";
import { verifyWalletSignature } from "./verify.ts";
import type { PrivyVerdict } from "../privy/server.ts";

/**
 * Signing in with Privy (email or Google, with an embedded Solana wallet), by Merrymen's pattern: TWO PROOFS, made of different evidence.
 *
 *   authentication   a Privy access token this server verified. The DID comes out of the token; the browser never says who it is.
 *   possession       the embedded wallet's signature over a challenge this server issued (the same one the wallet sign-in uses). The wallet is the address that
 *                    signed, and the request's own claim of an address is never read.
 *
 * Neither is enough alone. The DID alone would let a verified login claim any wallet it named, and a session authorizes everything, so a wallet nobody proved
 * possession of would be an account takeover with a valid token attached. The signature alone is the wallet sign-in, with no login behind it.
 *
 * The DID then decides the account: a login already linked gets ITS account back, so logging out and in again is the same account, and a login never takes over a
 * wallet whose account belongs to another login. This function never changes who owns anything else.
 */

export interface PrivyLoginInput {
  token: string | null;
  message: unknown;
  signature: unknown;
  /** How the person logged in, as the browser says; for display only, and anything unknown is "wallet". */
  provider?: unknown;
}

export interface PrivyLoginDeps {
  verifyToken: (token: string | null) => Promise<PrivyVerdict>;
  accounts: AccountStore;
  secret: string;
  domain: string;
  /** Seconds since 1970. */
  now: number;
}

export type PrivyLoginResult = { ok: true; account: Account; /** This login was linked to its account just now: its first sign-in. */ created: boolean } | { ok: false; status: 400 | 401 | 409; error: string };

const PROVIDERS = new Set<IdentityProvider>(["email", "google", "twitter", "passkey"]);
export const providerOf = (v: unknown): IdentityProvider => {
  const s = String(v ?? "").toLowerCase().replace(/_oauth$/, "");
  return s === "x" ? "twitter" : PROVIDERS.has(s as IdentityProvider) ? (s as IdentityProvider) : "wallet";
};

export async function completePrivyLogin(input: PrivyLoginInput, deps: PrivyLoginDeps): Promise<PrivyLoginResult> {
  // 1. Authentication.
  const verdict = await deps.verifyToken(input.token);
  if (!verdict.ok) return { ok: false, status: 401, error: verdict.why };
  // 2. The signed challenge: one this server issued for this site, not expired.
  if (typeof input.message !== "string" || typeof input.signature !== "string") return { ok: false, status: 400, error: "Send the message and the signature." };
  const checked = checkChallenge(input.message, { domain: deps.domain, secret: deps.secret, now: deps.now });
  if (!checked.ok) return { ok: false, status: 400, error: checked.reason === "expired" ? "That sign-in took too long. Try again." : "That sign-in message isn't valid. Try again." };
  // 3. Possession: the wallet named in the message signed it.
  if (!verifyWalletSignature(checked.address, input.message, input.signature)) return { ok: false, status: 401, error: "That signature doesn't match the wallet." };
  // Only now is the nonce used up, so a signature that did not pass cannot burn someone else's message.
  if (!(await deps.accounts.consumeNonce(checked.nonce, checked.expiresAt))) return { ok: false, status: 400, error: "That sign-in was already used. Try again." };
  // 4. The DID decides the account.
  const resolved = await deps.accounts.resolveOrClaimDid(checked.address, { did: verdict.identity.did, provider: providerOf(input.provider) });
  if (!resolved.ok) return { ok: false, status: 409, error: "That wallet already belongs to another login." };
  return { ok: true, account: resolved.account, created: resolved.created };
}
