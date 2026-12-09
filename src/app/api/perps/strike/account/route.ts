import { NextResponse } from "next/server";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { netOf, strikeCall } from "@/lib/server/strike.ts";

const NO_STORE = { "cache-control": "no-store" };

interface StrikeAccount {
  wallet_balance?: string;
  available_balance?: string;
  unrealized_pnl?: string;
  margin_balance?: string;
  total_margin?: string;
  symbol_settings?: Record<string, { leverage?: number; margin_mode?: string }>;
}
interface StrikePosition {
  id: number;
  symbol: string;
  size: string;
  entry_price: string;
  leverage: number;
  margin_mode: string;
  upnl: string;
  liquidation_price: string;
}

/** The person's Strike balance and open positions. GET /api/perps/strike/account  ->  { account, positions }.  401 not signed in, 409 not connected, 429 too many, 502 Strike can't be reached. */
export async function GET(request: Request) {
  const me = await accountFor(request);
  if (!me) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const net = netOf(new URL(request.url).searchParams.get("net"));
  const limit = await hitRateLimit(`strike-account:${me.id}`, 60, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: NO_STORE });
  const [acc, pos] = await Promise.all([strikeCall<StrikeAccount>(me.id, "GET", "/v2/account", undefined, { net }), strikeCall<{ positions?: StrikePosition[] }>(me.id, "GET", "/v2/positions", undefined, { net })]);
  if (!acc.ok) return NextResponse.json({ error: acc.error }, { status: acc.status, headers: NO_STORE });
  if (!pos.ok) return NextResponse.json({ error: pos.error }, { status: pos.status, headers: NO_STORE });
  return NextResponse.json({ account: acc.data, positions: pos.data.positions ?? [] }, { headers: NO_STORE });
}
