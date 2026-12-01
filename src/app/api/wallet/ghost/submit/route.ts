import { NextResponse } from "next/server";
import { getAuthSecret } from "@/lib/auth/secret.ts";
import { GhostError, ghostEnabled, submitSponsored } from "@/lib/ghost/relayer.ts";
import { checkTicket } from "@/lib/ghost/ticket.ts";
import { accountFor } from "@/lib/server/auth.ts";

const NO_STORE = { "cache-control": "no-store" };
/** A signed transfer is small; anything much bigger is not one. */
const MAX_BASE64 = 4096;

/** Sends a transfer the wallet has signed, with its fee covered. `POST { "transaction": "<base64, signed>", "ticket" }`, the ticket being the one prepare gave for it. Returns `{ "signature" }`. */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const secret = getAuthSecret();
  if (!ghostEnabled() || !secret) return NextResponse.json({ error: "Fees can't be covered right now." }, { status: 503, headers: NO_STORE });
  const b = (await request.json().catch(() => null)) as { transaction?: unknown; ticket?: unknown } | null;
  if (typeof b?.transaction !== "string" || b.transaction.length === 0 || b.transaction.length > MAX_BASE64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b.transaction) || typeof b.ticket !== "string") {
    return NextResponse.json({ error: "Send the signed transfer." }, { status: 400, headers: NO_STORE });
  }
  if (!checkTicket(secret, account.id, b.transaction, b.ticket, Math.floor(Date.now() / 1000))) {
    return NextResponse.json({ error: "That transfer wasn't asked for, or took too long. Start it again." }, { status: 403, headers: NO_STORE });
  }
  try {
    return NextResponse.json(await submitSponsored(b.transaction), { headers: NO_STORE });
  } catch (e) {
    if (e instanceof GhostError) return NextResponse.json({ error: e.message }, { status: e.status, headers: NO_STORE });
    return NextResponse.json({ error: "The transfer couldn't be sent.", }, { status: 502, headers: NO_STORE });
  }
}
