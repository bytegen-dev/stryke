import { NextResponse } from "next/server";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";
import { BACKGROUND_TYPES, MAX_BACKGROUND_BYTES, cleanName } from "@/lib/pnl/store.ts";

const NO_STORE = { "cache-control": "no-store" };

/** The account's saved P&L card backgrounds, the one used last first: `{ backgrounds: [{ id, name, mime, size, lastUsedAt }] }`. */
export async function GET(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  return NextResponse.json({ backgrounds: await getStores().pnl.list(account.id) }, { headers: NO_STORE });
}

/**
 * Keeps a picture, GIF or short video as a card background. The file itself is the request body, its type is the content type, and its name comes in the `x-file-name` header
 * (URL-encoded). At most 1.5 MB; an account keeps one, and a new one replaces it. 201 with its details, 400 a type that is not allowed or an empty file, 413 too big.
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const limit = await hitRateLimit(`pnl-bg:${account.id}`, 20, 3600);
  if (!limit.ok) return NextResponse.json({ error: "Too many uploads. Try again later." }, { status: 429, headers: { ...NO_STORE, "retry-after": String(limit.resetSeconds) } });
  const mime = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!BACKGROUND_TYPES.includes(mime)) return NextResponse.json({ error: "Use a PNG, JPG, WebP, GIF, MP4 or WebM file." }, { status: 400, headers: NO_STORE });
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BACKGROUND_BYTES) return NextResponse.json({ error: "That file is over 1.5 MB, too big to save." }, { status: 413, headers: NO_STORE });
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength === 0) return NextResponse.json({ error: "That file is empty." }, { status: 400, headers: NO_STORE });
  if (bytes.byteLength > MAX_BACKGROUND_BYTES) return NextResponse.json({ error: "That file is over 1.5 MB, too big to save." }, { status: 413, headers: NO_STORE });
  let name = "";
  try {
    name = decodeURIComponent(request.headers.get("x-file-name") ?? "");
  } catch {
    /* an unreadable name becomes the default */
  }
  const meta = await getStores().pnl.add(account.id, { name: cleanName(name), mime, bytes });
  return NextResponse.json({ background: meta }, { status: 201, headers: NO_STORE });
}
