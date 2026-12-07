import { NextResponse } from "next/server";
import { hashSecret } from "@/lib/hash.ts";
import { parseClearinghouse, parseFills } from "@/lib/perps/hyperliquid.ts";
import { isEvmAddress } from "@/lib/perps/signed.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { callerIp } from "@/lib/server/auth.ts";
import { hlInfo } from "@/lib/server/livePerps.ts";

/**
 * GET ?address=0x...: one Hyperliquid account's open positions and latest trades, read live from Hyperliquid's public data:
 * { accountValue, positions: LivePosition[], fills: LiveFill[] (newest first, at most 15) }. 400 not an address, 429 too many, 502 Hyperliquid can't be reached.
 */
export async function GET(request: Request) {
  const address = new URL(request.url).searchParams.get("address");
  if (!isEvmAddress(address)) return NextResponse.json({ error: "Choose a trader." }, { status: 400 });
  const limit = await hitRateLimit(`perps-trader:${hashSecret(callerIp(request)).slice(0, 16)}`, 60, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429 });
  const user = address.toLowerCase();
  try {
    const [state, fills] = await Promise.all([hlInfo<unknown>({ type: "clearinghouseState", user }), hlInfo<unknown>({ type: "userFills", user })]);
    const summary = parseClearinghouse(state);
    const recent = parseFills(fills).sort((a, b) => b.time - a.time).slice(0, 15);
    return NextResponse.json({ accountValue: summary.accountValue, positions: summary.positions, fills: recent }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Hyperliquid can't be reached right now. Try again in a moment." }, { status: 502 });
  }
}
