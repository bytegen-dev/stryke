import { NextResponse } from "next/server";
import { getAuthSecret } from "@/lib/auth/secret.ts";
import { accountFor, siteDomain } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";
import { proveWallet } from "@/lib/watch/proof.ts";
import { toPublic } from "@/lib/watch/public.ts";

const NO_STORE = { "cache-control": "no-store" };

/** Verifies control of one of the account's watched Solana wallets and unlocks wallet actions for it. */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });

  const body = (await request.json().catch(() => null)) as { id?: unknown; message?: unknown; signature?: unknown } | null;
  if (typeof body?.id !== "string" || !body.id.trim()) return NextResponse.json({ error: "Choose a wallet to import." }, { status: 400, headers: NO_STORE });

  const watches = getStores().watches;
  const watch = await watches.get(account.id, body.id.trim());
  if (!watch) return NextResponse.json({ error: "That watched wallet wasn't found." }, { status: 404, headers: NO_STORE });
  if (watch.chain !== "solana") return NextResponse.json({ error: "Wallet import is currently available for Solana wallets only." }, { status: 400, headers: NO_STORE });

  const secret = getAuthSecret();
  if (!secret) return NextResponse.json({ error: "Signing isn't set up yet." }, { status: 503, headers: NO_STORE });
  const proof = await proveWallet(body, { accounts: getStores().accounts, secret, domain: siteDomain(request), now: Math.floor(Date.now() / 1000) }, "import");
  if (!proof.ok) return NextResponse.json({ error: proof.error }, { status: proof.status, headers: NO_STORE });
  if (proof.wallet !== watch.wallet) return NextResponse.json({ error: "The signed wallet doesn't match this watch." }, { status: 401, headers: NO_STORE });

  await watches.update(account.id, watch.id, { imported: true });
  return NextResponse.json({ watch: toPublic({ ...watch, imported: true }) }, { headers: NO_STORE });
}
