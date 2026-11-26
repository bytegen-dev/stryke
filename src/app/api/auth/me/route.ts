import { NextResponse } from "next/server";
import { accountFor } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";

/** Who is signed in: `{ account: { id, wallet, plan, login, displayName, avatar }, credits }` (`login` is how a Privy login signed in, or null for a wallet extension), or `{ account: null }`. */
export async function GET(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ account: null }, { headers: { "cache-control": "no-store" } });
  const { ledger, accounts } = getStores();
  const [credits, login, profile] = await Promise.all([ledger.balance(account.id), accounts.loginOf(account.id), accounts.getProfile(account.id)]);
  return NextResponse.json({ account: { id: account.id, wallet: account.wallet, plan: account.plan, login, displayName: profile.displayName, avatar: profile.avatar }, credits }, { headers: { "cache-control": "no-store" } });
}
