import { NextResponse } from "next/server";
import { hashSecret } from "@/lib/hash.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor, callerIp } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";
import { executionReport, type Fill, type MinuteCandle } from "@/lib/research/execution.ts";
import { minuteCandle, solPool } from "@/lib/server/research.ts";

const NO_STORE = { "cache-control": "no-store" };
/** The most recent swaps compared in one request: each needs its own candle from the price source. */
const MAX_FILLS = 20;

/**
 * Compares a watched Solana wallet's most recent swaps with the market price of the minute each happened in (the middle of the pool's one-minute candle, in SOL), and totals the
 * cost. Only tokens with a pool quoted in SOL can be compared.
 *
 *   GET /api/research/execution?watch=<id>   ->   { wallet, compared, notComparable, report }
 */
export async function GET(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const limit = await hitRateLimit(`research-exec:${hashSecret(callerIp(request)).slice(0, 16)}`, 10, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: { ...NO_STORE, "retry-after": String(limit.resetSeconds) } });
  const id = new URL(request.url).searchParams.get("watch");
  const list = (await getStores().watches.list(account.id)).filter((w) => w.chain === "solana");
  const watch = id ? list.find((w) => w.id === id) : list[0];
  if (!watch) return NextResponse.json({ error: "Watch a Solana wallet first." }, { status: 404, headers: NO_STORE });
  const trades = [...(watch.state?.trades ?? [])].filter((t) => t.amount > 0 && t.tokens > 0).sort((a, b) => b.time - a.time).slice(0, MAX_FILLS);
  const fills: Fill[] = trades.map((t) => ({ signature: t.signature, mint: t.mint, side: t.side, tokens: t.tokens, amount: t.amount, time: t.time }));
  try {
    const pools = new Map<string, string | null>();
    for (const mint of new Set(fills.map((f) => f.mint))) pools.set(mint, await solPool(mint).catch(() => null));
    const candles = new Map<string, MinuteCandle[]>();
    let notComparable = 0;
    for (const f of fills) {
      const pool = pools.get(f.mint);
      if (!pool) {
        notComparable++;
        continue;
      }
      const c = await minuteCandle(pool, f.mint, f.time).catch(() => null);
      if (c) candles.set(f.mint, [...(candles.get(f.mint) ?? []), c]);
    }
    const report = executionReport(fills.filter((f) => pools.get(f.mint)), candles);
    return NextResponse.json({ wallet: watch.wallet, name: watch.name, swaps: fills.length, notComparable, report }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "The price history is unavailable right now. Try again in a moment." }, { status: 502, headers: NO_STORE });
  }
}
