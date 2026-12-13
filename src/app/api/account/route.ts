import { holdsMoney } from "@/lib/server/agentWallet.ts";
import { NextResponse } from "next/server";
import { cleanUserProfile } from "@/lib/accounts/profile.ts";
import { deletePrivyUser, privyConfigured } from "@/lib/privy/server.ts";
import { accountFor, sessionCookie } from "@/lib/server/auth.ts";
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

/** Deletes the signed-in account and everything kept for it, then clears the session. A Privy login is deleted at Privy first (502 and nothing deleted if that fails). `DELETE` with `{ "confirm": true }`: nothing is deleted without it. It cannot be undone. */
export async function DELETE(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || (body as { confirm?: unknown }).confirm !== true) return NextResponse.json({ error: "Confirm that you want to delete your account." }, { status: 400, headers: NO_STORE });
  const { accounts } = getStores();
  // Money in a CoTrader's wallet would be lost with the login.
  const holds = await holdsMoney(account.id).catch(() => null);
  if (holds !== false) return NextResponse.json({ error: holds ? "A CoTrader's wallet still holds money. Withdraw it first." : "A CoTrader's wallet couldn't be checked. Try again in a moment." }, { status: 409, headers: NO_STORE });
  // The login goes first: if Privy cannot remove it the account is kept, so the person can try again (the DID is only known from the account).
  const did = await accounts.didOf(account.id);
  if (did && privyConfigured() && (await deletePrivyUser(did)) === "failed") return NextResponse.json({ error: "Your sign-in could not be removed. Try again in a moment." }, { status: 502, headers: NO_STORE });
  await accounts.deleteAccount(account.id);
  return NextResponse.json({ ok: true }, { headers: { ...NO_STORE, "set-cookie": sessionCookie(null) } });
}
