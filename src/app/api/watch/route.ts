import { NextResponse, after } from "next/server";
import { chainOf, DEFAULT_CHAIN, isAddressFor, isChainId, type ChainId } from "@/lib/chain/chains.ts";
import type { Unit } from "@/lib/cotrader/rules.ts";
import { getAuthSecret } from "@/lib/auth/secret.ts";
import { accountFor, siteDomain } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";
import { syncWebhookNow } from "@/lib/server/webhook.ts";
import { proveWallet } from "@/lib/watch/proof.ts";
import { DEFAULT_RULES } from "@/lib/watch/rules.ts";
import { watchStrykeWallet } from "@/lib/watch/own.ts";
import { MAX_WATCHES } from "@/lib/watch/store.ts";
import { cleanWalletName } from "@/lib/watch/name.ts";
import { toPublic } from "@/lib/watch/public.ts";

const NO_STORE = { "cache-control": "no-store" };

/** The signed-in account's watched wallets, and its newest alerts. 401 when nobody is signed in. */
export async function GET(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const { watches } = getStores();
  const [first, alerts] = await Promise.all([watches.list(account.id), watches.listAlerts(account.id, 50)]);
  let list = first;
  // The Stryke wallet is always watched, and never counts toward the most a person may add.
  if (!list.some((w) => w.wallet === account.wallet && w.chain === DEFAULT_CHAIN) && (await watchStrykeWallet(watches, account.id, account.wallet))) {
    list = await watches.list(account.id);
    after(syncWebhookNow);
  }
  return NextResponse.json({ watches: list.map((w) => toPublic(w)), alerts, max: MAX_WATCHES, free: [account.wallet] }, { headers: NO_STORE });
}

/**
 * Starts watching a wallet on a chain.
 *
 *   POST {}                                          the account's own wallet, already proven when it signed in with it
 *   POST { "wallet": "<address>", "chain": "<id>" }  any wallet, by its address alone: it is only read, so no proof is asked
 *   Any of these may also carry "name": what to call the wallet (the page names the Stryke wallet and connected wallets by default).
 *   POST { "message": "...", "signature": "..." }    a Solana wallet the person proves they control: the message is one issued for watching (POST /api/auth/challenge with
 *                                                    purpose "watch") and the signature is that wallet's own. The wallet is the one named in the message.
 *
 * `chain` is one of the ids in the registry, Solana when left out. It starts with the default rules, which the person can change. 401 not signed in or a signature that
 * does not match, 400 a bad address for that chain or a bad or used message, 409 already watched or the most is reached.
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const body = (await request.json().catch(() => null)) as { wallet?: unknown; message?: unknown; signature?: unknown; chain?: unknown; name?: unknown } | null;
  const chain: ChainId = isChainId(body?.chain) ? body.chain : DEFAULT_CHAIN;
  let wallet = account.wallet;
  if (body?.message !== undefined || body?.signature !== undefined) {
    const secret = getAuthSecret();
    if (!secret) return NextResponse.json({ error: "Sign-in isn't set up yet." }, { status: 503, headers: NO_STORE });
    const proof = await proveWallet(body, { accounts: getStores().accounts, secret, domain: siteDomain(request), now: Math.floor(Date.now() / 1000) });
    if (!proof.ok) return NextResponse.json({ error: proof.error }, { status: proof.status, headers: NO_STORE });
    wallet = proof.wallet;
  } else if (typeof body?.wallet === "string" && body.wallet.trim()) {
    wallet = body.wallet.trim();
  }
  if (!isAddressFor(chain, wallet)) return NextResponse.json({ error: `That doesn't look like a ${chainOf(chain).label} wallet address.` }, { status: 400, headers: NO_STORE });
  const unit: Unit = chainOf(chain).native.symbol;
  const added = await getStores().watches.add(account.id, chain, wallet, DEFAULT_RULES, unit, [account.wallet]);
  if (!added.ok) return NextResponse.json({ error: added.reason === "exists" ? "You are already watching that wallet." : `You can watch up to ${MAX_WATCHES} wallets.` }, { status: 409, headers: NO_STORE });
  const name = typeof body?.name === "string" ? cleanWalletName(body.name) : "";
  if (name) {
    await getStores().watches.update(account.id, added.watch.id, { name });
    added.watch.name = name;
  }
  after(syncWebhookNow); // tells Helius to watch the new wallet too (does nothing without a public address, and only Solana wallets are sent)
  return NextResponse.json({ watch: toPublic(added.watch) }, { status: 201, headers: NO_STORE });
}
