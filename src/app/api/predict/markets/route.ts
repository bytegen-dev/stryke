import { NextResponse } from "next/server";
import { accountFor } from "@/lib/server/auth.ts";
import { MAX_HELD, predictState } from "@/lib/server/predict.ts";

const NO_STORE = { "cache-control": "no-store" };

/**
 * The questions the demo account can buy into, from Polymarket at its odds, and those named in `ids` (the ones held), even when they have ended.
 *
 *   GET /api/predict/markets?ids=a,b   ->   { markets }
 */
export async function GET(request: Request) {
  if (!(await accountFor(request))) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const ids = (new URL(request.url).searchParams.get("ids") ?? "").split(",").filter((id) => /^\d{1,19}$/.test(id)).slice(0, MAX_HELD);
  return NextResponse.json(await predictState(ids), { headers: NO_STORE });
}
