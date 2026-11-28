import { NextResponse } from "next/server";
import { getPriceLookup } from "@/lib/prices/live.ts";
import { chainOf, DEFAULT_CHAIN } from "@/lib/chain/chains.ts";
import { priceCalls } from "@/lib/trade/price.ts";
import { isSolanaAddress } from "@/lib/trade/telegram.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { hashSecret } from "@/lib/hash.ts";

/** Each coin is one price lookup on the free price sources, about a second apiece, so a request takes a few coins and stops well before the limit. */
export const maxDuration = 60;

/** Coins in one request, how long a request may spend pricing them, and how far back a call may be (a year and a bit, the most the prices are worth reading for). */
const MAX_COINS = 12;
const BUDGET_MS = 40_000;
const MAX_AGE_SECONDS = 400 * 86400;

/**
 * How calls turned out, for the call scorecard.
 *
 *   POST { "calls": [{ "mint": "<coin address>", "time": <seconds since 1970> }, ...] }     at most 12 coins
 *
 * Answers 200 with `results`: for each coin, `{status:"ok", outcome}` (see CallOutcome in lib/trade/score.ts), `{status:"unpriced"}` when no price history was found,
 * or `{status:"later"}` when this request ran out of time (ask for it again). 400 a bad request, 429 too many tries, 502 a price source failed.
 * Only coin addresses and times arrive here: the chat they came from is read in the visitor's browser and never sent.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { calls?: unknown } | null;
  const raw = Array.isArray(body?.calls) ? (body!.calls as unknown[]) : null;
  if (!raw || raw.length === 0 || raw.length > MAX_COINS) return NextResponse.json({ error: `Send between 1 and ${MAX_COINS} tokens at a time.` }, { status: 400 });
  const now = Math.floor(Date.now() / 1000);
  const calls: { mint: string; time: number }[] = [];
  for (const c of raw) {
    const x = c as { mint?: unknown; time?: unknown };
    if (typeof x?.mint !== "string" || !isSolanaAddress(x.mint) || typeof x.time !== "number" || !Number.isFinite(x.time) || x.time > now + 60 || x.time < now - MAX_AGE_SECONDS) {
      return NextResponse.json({ error: "A call needs a token address and a time within the last 400 days." }, { status: 400 });
    }
    calls.push({ mint: x.mint, time: Math.floor(x.time) });
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
  const perPerson = await hitRateLimit(`trade-calls:${hashSecret(ip).slice(0, 16)}`, 40, 600);
  if (!perPerson.ok) return NextResponse.json({ error: "You've scored a lot of calls. Try again in a few minutes." }, { status: 429, headers: { "retry-after": String(perPerson.resetSeconds) } });
  const everyone = await hitRateLimit("trade-calls:all", 800, 3600);
  if (!everyone.ok) return NextResponse.json({ error: "Lots of people are scoring calls right now. Try again in a few minutes." }, { status: 429, headers: { "retry-after": String(everyone.resetSeconds) } });

  try {
    const deadline = Date.now() + BUDGET_MS;
    const lookup = getPriceLookup();
    const chain = chainOf(DEFAULT_CHAIN); // the calls scored here are coin addresses, which are Solana ones
    const results = await priceCalls(calls, { prices: (mint, from, now) => lookup(chain, mint, from, now), now: () => now, outOfTime: () => Date.now() > deadline });
    return NextResponse.json({ results }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    console.error("trade calls price failed:", e instanceof Error ? e.message : "unknown error");
    return NextResponse.json({ error: "Couldn't price these calls. Try again shortly." }, { status: 502, headers: { "cache-control": "no-store" } });
  }
}
