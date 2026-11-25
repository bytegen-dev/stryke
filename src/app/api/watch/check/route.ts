import { NextResponse } from "next/server";
import { hashSecret } from "@/lib/hash.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { runCheck } from "@/lib/server/runCheck.ts";
import { getStores } from "@/lib/server/stores.ts";
import { getCheckDeps } from "@/lib/watch/live.ts";

/** The first check of a wallet reads back a long way and prices what it finds, so a check may take most of a minute. */
export const maxDuration = 60;

/**
 * Checks the account's watched wallets: reads what is new, values the holdings, runs the rules, stores any new alerts and pushes them.
 *
 *   POST { "id"?: "<watch id>", "utcOffsetMinutes"?: <number> }     one wallet, or all of the account's when `id` is left out
 *
 * Answers with each wallet's positions as of now and the alerts that were new in this check. A wallet that could not be read right now comes back with an `error` and is
 * simply tried again next time; one checked a moment ago, or being checked already, is answered from what is stored. 401 not signed in, 429 too many checks, 503 the
 * chain reader is not set up (no HELIUS_API_KEY).
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401 });
  const deps = getCheckDeps();
  if (!deps) return NextResponse.json({ error: "Wallet watching isn't set up yet." }, { status: 503 });
  const limit = await hitRateLimit(`watch-check:${hashSecret(account.id).slice(0, 16)}`, 60, 600);
  if (!limit.ok) return NextResponse.json({ error: "Too many checks. Try again in a few minutes." }, { status: 429, headers: { "retry-after": String(limit.resetSeconds) } });

  const body = (await request.json().catch(() => null)) as { id?: unknown; utcOffsetMinutes?: unknown } | null;
  const offset = typeof body?.utcOffsetMinutes === "number" && Number.isFinite(body.utcOffsetMinutes) ? Math.max(-840, Math.min(840, Math.round(body.utcOffsetMinutes))) : undefined;
  const { watches } = getStores();
  const mine = typeof body?.id === "string" ? [await watches.get(account.id, body.id)].filter((w) => w !== null) : await watches.list(account.id);

  const results = [];
  for (const watch of mine) results.push(await runCheck(watch, deps, { utcOffsetMinutes: offset }));
  return NextResponse.json({ results }, { headers: { "cache-control": "no-store" } });
}
