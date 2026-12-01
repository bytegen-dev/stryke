import { NextResponse } from "next/server";
import { accountFor } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";
import { cleanWalletName } from "@/lib/watch/name.ts";

/** Names a watched wallet, or clears its name with an empty one. `POST { "id": "<watch id>", "name": "Main" }`. 401 not signed in, 400 a name that is not text, 404 not the account's watch. */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { id?: unknown; name?: unknown } | null;
  if (typeof body?.id !== "string" || typeof body.name !== "string") return NextResponse.json({ error: "Send the wallet and its name." }, { status: 400 });
  const watch = await getStores().watches.get(account.id, body.id);
  if (!watch) return NextResponse.json({ error: "That wallet isn't being watched." }, { status: 404 });
  const name = cleanWalletName(body.name);
  await getStores().watches.update(account.id, watch.id, { name });
  return NextResponse.json({ name }, { headers: { "cache-control": "no-store" } });
}
