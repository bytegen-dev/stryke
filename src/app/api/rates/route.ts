import { NextResponse } from "next/server";
import { getPriceLookup } from "@/lib/prices/live.ts";
import { CHAINS, type Chain, type NativeSymbol } from "@/lib/chain/chains.ts";
import { NATIVE } from "@/lib/displayMoney.ts";
import { CURRENCIES } from "@/lib/currencies.ts";

/** What is needed to show amounts in other currencies: the dollar price of each chain's own coin (kept a minute) and the day's exchange rates (kept an hour). */
interface Cache {
  native: { at: number; value: Partial<Record<NativeSymbol, number>> };
  fx: { at: number; perUsd: Record<string, number> };
  /** A refresh that is already running, so a burst of requests starts one lookup, not many. */
  refreshing: { native?: Promise<void>; fx?: Promise<void> };
}
const cache = (): Cache => {
  const g = globalThis as { __replayRates?: Cache };
  return (g.__replayRates ??= { native: { at: 0, value: {} }, fx: { at: 0, perUsd: {} }, refreshing: {} });
};

/** One chain per coin, to price SOL, ETH and BNB once each (Ether is the same coin on every EVM chain it runs on). */
const ONE_PER_COIN: Chain[] = [CHAINS.solana, CHAINS.ethereum, CHAINS.bnb];

/**
 * Both are served from memory the moment they are asked for. When what is kept has gone stale it is still served, and a refresh starts in the background, so a
 * person never waits on the price lookup (which can take seconds) except for the very first request after the server starts.
 */
async function refreshNative(c: Cache): Promise<void> {
  const t = Math.floor(Date.now() / 1000);
  const found: Partial<Record<NativeSymbol, number>> = { ...c.native.value };
  const priced = new Set<NativeSymbol>();
  await Promise.all(
    ONE_PER_COIN.map(async (chain) => {
      try {
        const series = await getPriceLookup()(chain, chain.native.price.address, t - 3 * 3600, t);
        const last = series?.candles.length ? [...series.candles].sort((a, b) => a.t - b.t).at(-1) : null;
        if (last && last.c > 0) {
          found[chain.native.symbol] = last.c;
          priced.add(chain.native.symbol);
        }
      } catch {
        /* keep the last known price for this coin */
      }
    }),
  );
  // HYPE, Elysium's coin, is priced by Hyperliquid's own markets: its perpetual's mid price. The same answer stands in for any coin the price lookup could not get
  // (its providers run out of room), since without SOL's price every SOL amount is stuck in SOL whatever currency was chosen.
  try {
    const res = await fetch("https://api.hyperliquid.xyz/info", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: "allMids" }), signal: AbortSignal.timeout(8_000) });
    const mids = res.ok ? ((await res.json()) as Record<string, unknown>) : {};
    for (const symbol of ["HYPE", ...ONE_PER_COIN.map((chain) => chain.native.symbol)] as NativeSymbol[]) {
      const mid = Number(mids[symbol]);
      if (!priced.has(symbol) && Number.isFinite(mid) && mid > 0) found[symbol] = mid;
    }
  } catch {
    /* keep the last known prices */
  }
  if (Object.keys(found).length > 0) c.native = { at: Date.now(), value: found };
}

async function nativePrices(c: Cache): Promise<Partial<Record<NativeSymbol, number>>> {
  const stale = Object.keys(c.native.value).length === 0 || Date.now() - c.native.at >= 60_000;
  if (stale && !c.refreshing.native) c.refreshing.native = refreshNative(c).finally(() => (c.refreshing.native = undefined));
  if (Object.keys(c.native.value).length === 0) await c.refreshing.native; // nothing to serve yet: wait for the first one
  return c.native.value;
}

async function refreshFx(c: Cache): Promise<void> {
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD", { signal: AbortSignal.timeout(8_000) });
    if (res.ok) {
      const j = (await res.json()) as { rates?: Record<string, unknown> };
      const perUsd: Record<string, number> = {};
      for (const { code } of CURRENCIES) {
        const r = j.rates?.[code];
        if (code !== NATIVE && typeof r === "number" && r > 0) perUsd[code] = r;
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
 * GET -> { native: { SOL: 200, ETH: 3200, BNB: 600, HYPE: 40 }, perUsd: { NGN: 1500, ... } }
 * The dollar price of each chain's own coin and units of each supported currency per dollar. A coin whose price could not be found is simply missing. Public: it holds
 * nothing about anyone.
 */
export async function GET() {
  const c = cache();
  const [native, perUsd] = await Promise.all([nativePrices(c), fx(c)]);
  // `s-maxage` has the host's edge keep one answer for everyone, so the price providers are asked about once a minute in all, not once a minute by every server that wakes.
  return NextResponse.json({ native, perUsd }, { headers: { "cache-control": "public, max-age=30, s-maxage=60, stale-while-revalidate=300" } });
}
