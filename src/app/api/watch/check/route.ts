import { NextResponse } from "next/server";
import { hashSecret } from "@/lib/hash.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { runCheck, type RunResult } from "@/lib/server/runCheck.ts";
import { getStores } from "@/lib/server/stores.ts";
import { getCheckDeps } from "@/lib/watch/live.ts";
import { toPublic } from "@/lib/watch/public.ts";

/** The first check of a wallet reads back a long way and prices what it finds, so a check may take most of a minute. */
export const maxDuration = 60;

/**
 * Checks the account's watched wallets: reads what is new, values the holdings, runs the rules, stores any new alerts and pushes them.
 *
 *   POST { "id"?: "<watch id>", "utcOffsetMinutes"?: <number> }     one wallet, or all of the account's when `id` is left out
 *
 * Answers with each wallet's positions as of now and the alerts that were new in this check. A wallet that could not be read right now comes back with an `error` and is
 * simply tried again next time; one checked a moment ago, or being checked already, is answered from what is stored. 401 not signed in, 429 too many checks, 503 when
 * none of the chains being watched has its reader set up (no HELIUS_API_KEY for Solana, no ALCHEMY_API_KEY for the EVM chains).
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401 });
  const limit = await hitRateLimit(`watch-check:${hashSecret(account.id).slice(0, 16)}`, 60, 600);
  if (!limit.ok) return NextResponse.json({ error: "Too many syncs. Try again in a few minutes." }, { status: 429, headers: { "retry-after": String(limit.resetSeconds) } });

  const body = (await request.json().catch(() => null)) as { id?: unknown; utcOffsetMinutes?: unknown } | null;
  const offset = typeof body?.utcOffsetMinutes === "number" && Number.isFinite(body.utcOffsetMinutes) ? Math.max(-840, Math.min(840, Math.round(body.utcOffsetMinutes))) : undefined;
  const { watches } = getStores();
  const mine = typeof body?.id === "string" ? [await watches.get(account.id, body.id)].filter((w) => w !== null) : await watches.list(account.id);

  const results: RunResult[] = [];
  let ready = 0;
  const now = Math.floor(Date.now() / 1000);
  for (const watch of mine) {
    const deps = getCheckDeps(watch.chain);
    if (!deps) {
      const message = `Reading ${watch.chain} isn't set up yet.`;
      // Record that a check was attempted (and why it failed) so the card is not stuck on "reading for the first time" and the page stops polling.
      await watches.update(watch.accountId, watch.id, {
        state: { ...(watch.state ?? { trades: [], receives: [], newestSig: null }), checkedAt: now, lastError: message },
      });
      const saved = await watches.get(watch.accountId, watch.id);
      results.push({ watch: toPublic(saved ?? watch), newAlerts: [], error: message });
      continue;
    }
    ready++;
    results.push(await runCheck(watch, deps, { utcOffsetMinutes: offset }));
  }
  // Every watch is on a chain whose reader is not set up: say so, the way a missing HELIUS_API_KEY used to.
  if (mine.length > 0 && ready === 0) return NextResponse.json({ error: "Wallet watching isn't set up yet." }, { status: 503 });
  return NextResponse.json({ results }, { headers: { "cache-control": "no-store" } });
}
