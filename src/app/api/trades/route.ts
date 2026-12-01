import { NextResponse } from "next/server";
import { accountFor } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";
import { closedTrades, tradeHistory } from "@/lib/watch/history.ts";
import { toPublic } from "@/lib/watch/public.ts";

const NO_STORE = { "cache-control": "no-store" };

/** The signed-in account's watched wallets with each one's open positions, its trade history (newest first) and its finished trades (open to close, newest first). 401 when nobody is signed in. */
export async function GET(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const list = await getStores().watches.list(account.id);
  const wallets = list.map((w) => ({ ...toPublic(w), history: w.state ? tradeHistory(w.state.trades, w.state.receives) : [], closed: w.state ? closedTrades(w.state.trades, w.state.receives) : [] }));
  return NextResponse.json({ wallets }, { headers: NO_STORE });
}
