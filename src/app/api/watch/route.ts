import { NextResponse, after } from "next/server";
import { chainOf, DEFAULT_CHAIN, isAddressFor, isChainId, type ChainId } from "@/lib/chain/chains.ts";
import type { Unit } from "@/lib/cotrader/rules.ts";
import { getAuthSecret } from "@/lib/auth/secret.ts";
import { accountFor, siteDomain } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";
import { syncWebhookNow } from "@/lib/server/webhook.ts";
import { proveWallet } from "@/lib/watch/proof.ts";
import { DEFAULT_RULES } from "@/lib/watch/rules.ts";
import { MAX_WATCHES } from "@/lib/watch/store.ts";
import { toPublic } from "@/lib/watch/public.ts";

const NO_STORE = { "cache-control": "no-store" };

/** The signed-in account's watched wallets, and its newest alerts. 401 when nobody is signed in. */
export async function GET(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const { watches } = getStores();
  const [list, alerts] = await Promise.all([watches.list(account.id), watches.listAlerts(account.id, 50)]);
  return NextResponse.json({ watches: list.map((w) => toPublic(w)), alerts, max: MAX_WATCHES }, { headers: NO_STORE });
}

/**
 * Starts watching a wallet on a chain.
 *
 *   POST {}                                          the account's own wallet, already proven when it signed in with it
 *   POST { "wallet": "<address>", "chain": "<id>" }  any wallet, by its address alone: it is only read, so no proof is asked
 *   POST { "message": "...", "signature": "...", "purpose": "watch" | "import" } a Solana wallet the person proves they control with a one-time message.
 *
 * `chain` is one of the ids in the registry, Solana when left out. It starts with the default rules, which the person can change. 401 not signed in or a signature that
 * does not match, 400 a bad address for that chain or a bad or used message, 409 already watched or the most is reached.
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const body = (await request.json().catch(() => null)) as { wallet?: unknown; message?: unknown; signature?: unknown; purpose?: unknown; chain?: unknown } | null;
  const chain: ChainId = isChainId(body?.chain) ? body.chain : DEFAULT_CHAIN;
  let wallet = account.wallet;
  let imported = false;
  if (body?.message !== undefined || body?.signature !== undefined) {
    const secret = getAuthSecret();
    if (!secret) return NextResponse.json({ error: "Sign-in isn't set up yet." }, { status: 503, headers: NO_STORE });
    const proof = await proveWallet(body, { accounts: getStores().accounts, secret, domain: siteDomain(request), now: Math.floor(Date.now() / 1000) }, body?.purpose === "import" ? "import" : "watch");
    if (!proof.ok) return NextResponse.json({ error: proof.error }, { status: proof.status, headers: NO_STORE });
    wallet = proof.wallet;
    imported = true;
  } else if (typeof body?.wallet === "string" && body.wallet.trim()) {
    wallet = body.wallet.trim();
    imported = wallet === account.wallet;
  } else {
    imported = true;
  }
  if (!isAddressFor(chain, wallet)) return NextResponse.json({ error: `That doesn't look like a ${chainOf(chain).label} wallet address.` }, { status: 400, headers: NO_STORE });
  const unit: Unit = chainOf(chain).native.symbol;
  const added = await getStores().watches.add(account.id, chain, wallet, DEFAULT_RULES, unit, imported);
  if (!added.ok) return NextResponse.json({ error: added.reason === "exists" ? "You are already watching that wallet." : `You can watch up to ${MAX_WATCHES} wallets.` }, { status: 409, headers: NO_STORE });
  after(syncWebhookNow); // tells Helius to watch the new wallet too (does nothing without a public address, and only Solana wallets are sent)
  return NextResponse.json({ watch: toPublic(added.watch) }, { status: 201, headers: NO_STORE });
}
