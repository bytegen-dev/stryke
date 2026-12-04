import { NextResponse } from "next/server";
import { getAuthSecret } from "@/lib/auth/secret.ts";
import { isSolanaAddress } from "@/lib/base58.ts";
import { CLAIM_LAMPORTS, claimState, sendClaim, type ClaimState } from "@/lib/paper/relayer.ts";
import { hashSecret } from "@/lib/hash.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor, callerIp, siteDomain } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";
import { proveWallet } from "@/lib/watch/proof.ts";

const NO_STORE = { "cache-control": "no-store" };

/** Whether `wallet` is the account's Stryke wallet: the account's own wallet, on an account that signed in through Stryke (Privy) rather than with a wallet extension. */
async function isStrykeWallet(account: { id: string; wallet: string }, wallet: string): Promise<boolean> {
  return wallet === account.wallet && (await getStores().accounts.loginOf(account.id)) !== null;
}
const SOL = Number(CLAIM_LAMPORTS) / 1e9;

const WHY: Record<Exclude<ClaimState, "available">, { status: number; error: string }> = {
  claimed: { status: 409, error: "This wallet has already had its test SOL." },
  empty: { status: 503, error: "The test SOL is all given out for now. Use the public faucet instead." },
  limit: { status: 503, error: "Today's test SOL is all given out. Try again tomorrow, or use the public faucet." },
  other: { status: 403, error: "Stryke gives test SOL to Stryke wallets only. Use the public faucet for this one." },
  off: { status: 503, error: "Test SOL isn't available right now. Use the public faucet instead." },
};

/**
 * Whether a wallet can ask for test SOL: GET /api/paper/claim?wallet=<address>   ->   { state: "available" | "claimed" | "empty" | "off", sol }.
 * "off" is the server without its keys, "empty" the vault out of test SOL, "limit" the day's claims all taken, "claimed" a wallet that has had its share, and "other" a
 * wallet that is not the account's Stryke wallet. Test SOL goes only to the Stryke wallet of an account that signed in with Stryke (email, Google and the like, through
 * Privy), one per login, so one person cannot claim for many wallets. A wallet connected from an extension, or an account that signed in with one, uses the public faucet.
 */
export async function GET(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const wallet = new URL(request.url).searchParams.get("wallet") ?? "";
  if (!isSolanaAddress(wallet)) return NextResponse.json({ error: "Connect a wallet first." }, { status: 400, headers: NO_STORE });
  if (!(await isStrykeWallet(account, wallet))) return NextResponse.json({ state: "other", sol: SOL }, { headers: NO_STORE });
  try {
    return NextResponse.json({ state: await claimState(wallet), sol: SOL }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "The test network can't be reached right now." }, { status: 502, headers: NO_STORE });
  }
}

/**
 * Gives a wallet its test SOL, once. The wallet signs a message this server issued for this (POST /api/auth/challenge with purpose "claim"); the signature is checked, the
 * server approves that one wallet with its key, and the program sends 0.05 SOL from its vault. The relayer pays the network fee, so a wallet with nothing can ask.
 *
 *   POST /api/paper/claim   { wallet, message, signature }   ->   { signature, sol }
 *
 * 400 a message that is not right, 401 not signed in, 409 already had it, 429 too many, 502 the network, 503 empty or not set up.
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const secret = getAuthSecret();
  if (!secret) return NextResponse.json({ error: "Sign-in isn't set up yet." }, { status: 503, headers: NO_STORE });

  // A few tries a day for an account: the program lets each wallet claim once, and this stops one person from moving through wallets.
  const limit = await hitRateLimit(`paper-claim:${account.id}`, 3, 86_400);
  if (!limit.ok) return NextResponse.json({ error: "You have asked for test SOL a few times today. Try again tomorrow, or use the public faucet." }, { status: 429, headers: { ...NO_STORE, "retry-after": String(limit.resetSeconds) } });

  // And a few a day from one address, for someone who makes many accounts.
  const ipLimit = await hitRateLimit(`paper-claim-ip:${hashSecret(callerIp(request)).slice(0, 16)}`, 30, 86_400);
  if (!ipLimit.ok) return NextResponse.json({ error: "Too many requests for test SOL from here today. Try again tomorrow, or use the public faucet." }, { status: 429, headers: { ...NO_STORE, "retry-after": String(ipLimit.resetSeconds) } });

  const body = (await request.json().catch(() => null)) as { message?: unknown; signature?: unknown } | null;
  const proof = await proveWallet({ message: body?.message, signature: body?.signature }, { accounts: getStores().accounts, secret, domain: siteDomain(request), now: Math.floor(Date.now() / 1000) }, "claim");
  if (!proof.ok) return NextResponse.json({ error: proof.error }, { status: proof.status, headers: NO_STORE });
  if (!(await isStrykeWallet(account, proof.wallet))) return NextResponse.json({ error: WHY.other.error }, { status: WHY.other.status, headers: NO_STORE });

  try {
    const state = await claimState(proof.wallet);
    if (state !== "available") return NextResponse.json({ error: WHY[state].error }, { status: WHY[state].status, headers: NO_STORE });
    const signature = await sendClaim(proof.wallet);
    return NextResponse.json({ signature, sol: SOL }, { headers: NO_STORE });
  } catch (e) {
    // The person sees a plain message; the operator needs the real reason (a fee payer that can't pay, say) in the server log.
    console.error("paper claim failed:", e instanceof Error ? (e.cause ?? e.message) : e);
    const text = e instanceof Error && /taking too long|couldn't be sent/.test(e.message) ? e.message : "The test SOL couldn't be sent. Try again in a moment, or use the public faucet.";
    return NextResponse.json({ error: text }, { status: 502, headers: NO_STORE });
  }
}
