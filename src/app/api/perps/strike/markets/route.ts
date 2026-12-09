import { NextResponse } from "next/server";
import { netOf, strikeBase } from "@/lib/server/strike.ts";
import { accountFor } from "@/lib/server/auth.ts";

const NO_STORE = { "cache-control": "no-store" };

export interface StrikeMarket {
  symbol: string;
  name: string;
  /** The most leverage Strike allows for the smallest orders in this market. */
  maxLeverage: number;
  price: number;
}

/** Strike's open markets with their mark price and top leverage. GET /api/perps/strike/markets  ->  { markets }.  401 not signed in, 502 can't be read. */
export async function GET(request: Request) {
  if (!(await accountFor(request))) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const base = strikeBase(netOf(new URL(request.url).searchParams.get("net")));
  try {
    const [info, marks] = await Promise.all([
      fetch(`${base}/v2/markets`, { signal: AbortSignal.timeout(10_000) }).then((r) => r.json()) as Promise<{ markets?: Record<string, { symbol: string; name: string; status?: string; margin_tiers?: { max_leverage: number }[] }> }>,
      fetch(`${base}/price/v2/markPrice`, { signal: AbortSignal.timeout(10_000) }).then((r) => r.json()) as Promise<{ s: string; p: string }[]>,
    ]);
    const price = new Map(marks.map((m) => [m.s, Number(m.p)]));
    const markets: StrikeMarket[] = Object.values(info.markets ?? {})
      .filter((m) => m.status === "trading" && (price.get(m.symbol) ?? 0) > 0)
      .map((m) => ({ symbol: m.symbol, name: m.name, maxLeverage: Math.max(...(m.margin_tiers ?? [{ max_leverage: 1 }]).map((t) => t.max_leverage)), price: price.get(m.symbol) ?? 0 }));
    return NextResponse.json({ markets }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Strike's markets can't be read right now." }, { status: 502, headers: NO_STORE });
  }
}
