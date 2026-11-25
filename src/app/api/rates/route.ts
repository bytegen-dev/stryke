import { NextResponse } from "next/server";
import { getPriceLookup } from "@/lib/prices/live.ts";
import { SOL_MINT } from "@/lib/prices/prices.ts";
import { CURRENCIES } from "@/lib/currencies.ts";

/** What is needed to show SOL amounts in other currencies: the dollar price of SOL (kept a minute) and the day's exchange rates (kept an hour). */
interface Cache {
  solUsd: { at: number; value: number | null };
  fx: { at: number; perUsd: Record<string, number> };
}
const cache = (): Cache => {
  const g = globalThis as { __replayRates?: Cache };
  return (g.__replayRates ??= { solUsd: { at: 0, value: null }, fx: { at: 0, perUsd: {} } });
};

async function solUsd(c: Cache): Promise<number | null> {
  const now = Date.now();
  if (c.solUsd.value !== null && now - c.solUsd.at < 60_000) return c.solUsd.value;
  try {
    const t = Math.floor(now / 1000);
    const series = await getPriceLookup()(SOL_MINT, t - 3 * 3600, t);
    const last = series?.candles.length ? [...series.candles].sort((a, b) => a.t - b.t).at(-1) : null;
    if (last && last.c > 0) c.solUsd = { at: now, value: last.c };
  } catch {
    /* keep the last known price */
  }
  return c.solUsd.value;
}

async function fx(c: Cache): Promise<Record<string, number>> {
  const now = Date.now();
  if (Object.keys(c.fx.perUsd).length > 0 && now - c.fx.at < 3_600_000) return c.fx.perUsd;
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD", { signal: AbortSignal.timeout(8_000) });
    if (res.ok) {
      const j = (await res.json()) as { rates?: Record<string, unknown> };
      const perUsd: Record<string, number> = {};
      for (const { code } of CURRENCIES) {
        const r = j.rates?.[code];
        if (code !== "SOL" && typeof r === "number" && r > 0) perUsd[code] = r;
      }
      if (Object.keys(perUsd).length > 0) c.fx = { at: now, perUsd };
    }
  } catch {
    /* keep the last known rates */
  }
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
