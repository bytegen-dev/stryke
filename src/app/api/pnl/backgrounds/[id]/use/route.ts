import { NextResponse } from "next/server";
import { accountFor } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";

const NO_STORE = { "cache-control": "no-store" };

/** Makes a saved background the one used last, so it is the one that comes up first next time. 404 when the account has no such one. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const { id } = await params;
  if (!(await getStores().pnl.use(account.id, id))) return NextResponse.json({ error: "No such background." }, { status: 404, headers: NO_STORE });
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
