import { NextResponse, after } from "next/server";
import { runCheck } from "@/lib/server/runCheck.ts";
import { safeEqual } from "@/lib/server/safeEqual.ts";
import { getStores } from "@/lib/server/stores.ts";
import { getCheckDeps } from "@/lib/watch/live.ts";
import { affectedWallets } from "@/lib/watch/webhook.ts";

export const maxDuration = 60;

/** A wallet checked within this many seconds is left alone: a burst of events for one wallet (or spam sent to it) must not become a burst of reads. */
const MIN_GAP_SECONDS = 5;

/**
 * Where Helius tells us a wallet has something new.
 *
 *   POST [ <enhanced transaction>, ... ]     with the secret in the Authorization header
 *
 * The answer is immediate (Helius retries when it is slow); the checks of the wallets that are being watched run after it. Only the wallet addresses in the message are
 * used, and the check reads what happened from the chain itself. 401 without the secret, 503 when webhooks are not set up (no HELIUS_WEBHOOK_SECRET).
 */
export async function POST(request: Request) {
  const secret = process.env.HELIUS_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "Webhooks aren't set up." }, { status: 503 });
  if (!safeEqual(request.headers.get("authorization") ?? "", secret)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  const wallets = affectedWallets(await request.json().catch(() => null));
  if (wallets.length > 0) {
    after(async () => {
      const deps = getCheckDeps("solana"); // Helius only sends Solana wallets
      if (!deps) return;
      for (const watch of await getStores().watches.byChainWallets("solana", wallets)) await runCheck(watch, deps, { minGapSeconds: MIN_GAP_SECONDS });
    });
  }
  return NextResponse.json({ received: wallets.length });
}
