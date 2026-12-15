import { NextResponse } from "next/server";
import { hashSecret } from "@/lib/hash.ts";
import type { Headline } from "@/lib/news/cryptopanic.ts";
import { fetchNews } from "@/lib/news/rss.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { callerIp } from "@/lib/server/auth.ts";

const NO_STORE = { "cache-control": "no-store" };
/** One answer serves everyone for this long. */
const KEEP_MS = 5 * 60_000;
let kept: { at: number; rows: Headline[] } | null = null;

/** GET /api/news -> { rows, at }: the newest crypto headlines, each with where to read it. Written by others and unverified. */
export async function GET(request: Request) {
  const limit = await hitRateLimit(`news:${hashSecret(callerIp(request)).slice(0, 16)}`, 30, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: { ...NO_STORE, "retry-after": String(limit.resetSeconds) } });
  if (kept && Date.now() - kept.at < KEEP_MS) return NextResponse.json(kept, { headers: NO_STORE });
  try {
    kept = { at: Date.now(), rows: (await fetchNews(null, 20)).filter((h) => h.url).slice(0, 6) };
    return NextResponse.json(kept, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "The news is unavailable right now. Try again in a moment." }, { status: 502, headers: NO_STORE });
  }
}
