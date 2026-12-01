import { NextResponse } from "next/server";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { fetchImage } from "@/lib/server/imageProxy.ts";

const NO_STORE = { "cache-control": "no-store" };

/**
 * A token's picture, passed through from this site so a card can be drawn with it: `GET /api/img?u=<https address>`. Signed in only, a limited number a minute, public https
 * addresses only, picture types only (not SVG), at most 3 MB. 404 when it cannot be had.
 */
export async function GET(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const limit = await hitRateLimit(`img:${account.id}`, 120, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many pictures. Try again in a moment." }, { status: 429, headers: { ...NO_STORE, "retry-after": String(limit.resetSeconds) } });
  const image = await fetchImage(new URL(request.url).searchParams.get("u"));
  if (!image) return NextResponse.json({ error: "That picture couldn't be had." }, { status: 404, headers: NO_STORE });
  return new Response(image.bytes as unknown as BodyInit, { headers: { "content-type": image.type, "cache-control": "private, max-age=86400", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox" } });
}
