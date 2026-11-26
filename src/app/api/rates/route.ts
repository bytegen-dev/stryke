import { NextResponse } from "next/server";
import { getPriceLookup } from "@/lib/prices/live.ts";
import { SOL_MINT } from "@/lib/prices/prices.ts";
import { CURRENCIES } from "@/lib/currencies.ts";

/** What is needed to show SOL amounts in other currencies: the dollar price of SOL (kept a minute) and the day's exchange rates (kept an hour). */
interface Cache {
  solUsd: { at: number; value: number | null };
  fx: { at: number; perUsd: Record<string, number> };
  /** A refresh that is already running, so a burst of requests starts one lookup, not many. */
  refreshing: { solUsd?: Promise<void>; fx?: Promise<void> };
}
const cache = (): Cache => {
  const g = globalThis as { __replayRates?: Cache };
  return (g.__replayRates ??= { solUsd: { at: 0, value: null }, fx: { at: 0, perUsd: {} }, refreshing: {} });
};

/**
 * Both are served from memory the moment they are asked for. When what is kept has gone stale it is still served, and a refresh starts in the background, so a
 * person never waits on the price lookup (which can take seconds) except for the very first request after the server starts.
 */
async function refreshSolUsd(c: Cache): Promise<void> {
  try {
    const t = Math.floor(Date.now() / 1000);
    const series = await getPriceLookup()(SOL_MINT, t - 3 * 3600, t);
    const last = series?.candles.length ? [...series.candles].sort((a, b) => a.t - b.t).at(-1) : null;
    if (last && last.c > 0) c.solUsd = { at: Date.now(), value: last.c };
  } catch {
    /* keep the last known price */
  }
}

async function solUsd(c: Cache): Promise<number | null> {
  const stale = c.solUsd.value === null || Date.now() - c.solUsd.at >= 60_000;
  if (stale && !c.refreshing.solUsd) c.refreshing.solUsd = refreshSolUsd(c).finally(() => (c.refreshing.solUsd = undefined));
  if (c.solUsd.value === null) await c.refreshing.solUsd; // nothing to serve yet: wait for the first one
  return c.solUsd.value;
}

async function refreshFx(c: Cache): Promise<void> {
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD", { signal: AbortSignal.timeout(8_000) });
    if (res.ok) {
      const j = (await res.json()) as { rates?: Record<string, unknown> };
      const perUsd: Record<string, number> = {};
      for (const { code } of CURRENCIES) {
        const r = j.rates?.[code];
        if (code !== "SOL" && typeof r === "number" && r > 0) perUsd[code] = r;
      }
      if (Object.keys(perUsd).length > 0) c.fx = { at: Date.now(), perUsd };
    }
  } catch {
    /* keep the last known rates */
  }
}

async function fx(c: Cache): Promise<Record<string, number>> {
  const none = Object.keys(c.fx.perUsd).length === 0;
  const stale = none || Date.now() - c.fx.at >= 3_600_000;
  if (stale && !c.refreshing.fx) c.refreshing.fx = refreshFx(c).finally(() => (c.refreshing.fx = undefined));
  if (none) await c.refreshing.fx;
  return c.fx.perUsd;
}

/**
 * GET -> { solUsd, perUsd: { NGN: 1500, ... } }
 * The dollar price of SOL and units of each supported currency per dollar. `solUsd` is null when no price could be found. Public: it holds nothing about anyone.
 */
export async function GET() {
  const c = cache();
  const [price, perUsd] = await Promise.all([solUsd(c), fx(c)]);
  return NextResponse.json({ solUsd: price, perUsd }, { headers: { "cache-control": "public, max-age=30" } });
}
