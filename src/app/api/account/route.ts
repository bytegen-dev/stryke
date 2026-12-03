import { NextResponse } from "next/server";
import { cleanUserProfile } from "@/lib/accounts/profile.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";

const NO_STORE = { "cache-control": "no-store" };

/** Saves how the person is known. `PUT { "displayName": "...", "avatar": "seed:..." | "data:image/...", }`; the name is required (400 when it is empty once cleaned); an empty picture means the one made from their wallet. What is not valid is dropped. The saved profile comes back. */
export async function PUT(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Send the name and picture." }, { status: 400, headers: NO_STORE });
  const profile = cleanUserProfile(body);
  if (!profile.displayName) return NextResponse.json({ error: "Choose a display name." }, { status: 400, headers: NO_STORE });
  await getStores().accounts.setProfile(account.id, profile);
  return NextResponse.json(profile, { headers: NO_STORE });
}
