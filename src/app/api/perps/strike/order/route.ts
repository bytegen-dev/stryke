import { NextResponse } from "next/server";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { maxStrikeOrderUsd, netOf, strikeBase, strikeCall } from "@/lib/server/strike.ts";

const NO_STORE = { "cache-control": "no-store" };
const SYMBOL = /^[A-Z0-9]{1,16}-USD$/;
const DECIMAL = /^\d{1,12}(\.\d{1,10})?$/;

interface MarketsBody {
  markets?: Record<string, { status?: string; default_leverage?: number; margin_tiers?: { max_notional: string; max_leverage: number }[] }>;
}

/**
 * Opening or closing a Strike position with the person's API wallet.
 *
 *   POST { symbol, side: "buy" | "sell", type: "market" | "limit", size, price?, leverage?, reduceOnly? }   ->   { ok: true, order }
 *
 * The leverage is set for the symbol first and may not be above what Strike allows for that size (its margin tiers). An order worth more than the server's cap is refused.
 * 401 not signed in, 400 a bad order or one Strike refused, 409 not connected, 429 too many, 502 Strike can't be reached.
 */
export async function POST(request: Request) {
  const me = await accountFor(request);
  if (!me) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const limit = await hitRateLimit(`strike-order:${me.id}`, 20, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many orders. Try again in a moment." }, { status: 429, headers: NO_STORE });
  const b = (await request.json().catch(() => null)) as { symbol?: unknown; side?: unknown; type?: unknown; size?: unknown; price?: unknown; leverage?: unknown; reduceOnly?: unknown; net?: unknown } | null;
  const net = netOf(b?.net);
  const bad = (error: string) => NextResponse.json({ error }, { status: 400, headers: NO_STORE });
  if (typeof b?.symbol !== "string" || !SYMBOL.test(b.symbol)) return bad("Choose a market.");
  if (b.side !== "buy" && b.side !== "sell") return bad("Choose buy or sell.");
  if (b.type !== "market" && b.type !== "limit") return bad("Choose a market or limit order.");
  if (typeof b.size !== "string" || !DECIMAL.test(b.size) || Number(b.size) <= 0) return bad("Enter a size.");
  if (b.type === "limit" && (typeof b.price !== "string" || !DECIMAL.test(b.price) || Number(b.price) <= 0)) return bad("Enter a limit price.");
  const leverage = b.leverage === undefined ? null : typeof b.leverage === "number" && Number.isInteger(b.leverage) && b.leverage >= 1 ? b.leverage : NaN;
  if (Number.isNaN(leverage)) return bad("Choose a whole-number leverage.");

  // What the market allows, and a price to size the order by, from Strike's public markets.
  const info = await fetch(`${strikeBase(net)}/v2/markets`, { signal: AbortSignal.timeout(10_000) }).then((r) => (r.ok ? (r.json() as Promise<MarketsBody>) : null)).catch(() => null);
  const market = info?.markets?.[b.symbol];
  if (!market || market.status !== "trading") return bad("That market isn't open for trading.");
  const mark = (await fetch(`${strikeBase(net)}/price/v2/markPrice?symbol=${b.symbol}`, { signal: AbortSignal.timeout(8_000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as { p?: string } | null;
  const px = Number(b.type === "limit" ? b.price : mark?.p);
  if (!Number.isFinite(px) || px <= 0) return bad("That market's price can't be read right now.");
  const notional = Number(b.size) * px;
  if (notional > maxStrikeOrderUsd()) return bad(`An order can be at most $${maxStrikeOrderUsd()} here.`);
  const tiers = market.margin_tiers ?? [];
  const cap = (tiers.find((t) => notional <= Number(t.max_notional)) ?? tiers[tiers.length - 1])?.max_leverage ?? market.default_leverage ?? 1;
  if (leverage !== null && leverage > cap) return bad(`Strike allows up to ${cap}x on an order this size.`);

  if (leverage !== null) {
    const set = await strikeCall(me.id, "POST", "/v2/leverage", { symbol: b.symbol, leverage }, { net });
    if (!set.ok) return NextResponse.json({ error: set.error }, { status: set.status, headers: NO_STORE });
  }
  const order = await strikeCall(me.id, "POST", "/v2/order", { symbol: b.symbol, side: b.side, type: b.type, size: b.size, ...(b.type === "limit" ? { price: b.price, time_in_force: "GTC" } : {}), ...(b.reduceOnly === true ? { reduce_only: true } : {}) }, { net });
  if (!order.ok) return NextResponse.json({ error: order.error }, { status: order.status, headers: NO_STORE });
  return NextResponse.json({ ok: true, order: order.data }, { status: 201, headers: NO_STORE });
}
