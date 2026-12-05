import { NextResponse } from "next/server";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { fetchMarketIcon } from "@/lib/server/perpIcon.ts";

const NO_STORE = { "cache-control": "no-store" };

/**
 * A perps market's icon from Hyperliquid, passed through from this site so the P&L card can draw it: `GET /api/perps/icon?m=<market>`. Signed in only, a limited number a
 * minute. The SVG is sent with a sandbox policy, so even opened on its own nothing in it can run. 404 when it cannot be had.
 */
export async function GET(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const limit = await hitRateLimit(`img:${account.id}`, 120, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many pictures. Try again in a moment." }, { status: 429, headers: { ...NO_STORE, "retry-after": String(limit.resetSeconds) } });
  const icon = await fetchMarketIcon(new URL(request.url).searchParams.get("m"));
  if (!icon) return NextResponse.json({ error: "That icon couldn't be had." }, { status: 404, headers: NO_STORE });
  return new Response(icon as unknown as BodyInit, {
    headers: { "content-type": "image/svg+xml", "cache-control": "private, max-age=86400", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox" },
  });
}
