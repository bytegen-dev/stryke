import { NextResponse } from "next/server";
import { accountFor } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";

const NO_STORE = { "cache-control": "no-store" };

/** Makes this CoTrader the one the chat opens with. `POST`, no body. 404 when the account has none with that id. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const done = await getStores().agent.setDefault(account.id, (await params).id);
  return done ? NextResponse.json({ ok: true }, { headers: NO_STORE }) : NextResponse.json({ error: "That CoTrader wasn't found." }, { status: 404, headers: NO_STORE });
}
