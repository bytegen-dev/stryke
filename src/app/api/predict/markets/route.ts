import { NextResponse } from "next/server";
import { accountFor } from "@/lib/server/auth.ts";
import { predictState } from "@/lib/server/predict.ts";

const NO_STORE = { "cache-control": "no-store" };

/**
 * The prediction markets the app runs on devnet with the pm-AMM program, with their chance and depth read from the chain, and the pUSD token they are traded in. Empty when the
 * server has no relayer key or the chain cannot be read: the screen then shows practice markets. Markets that are not open yet are opened in the background.
 *
 *   GET /api/predict/markets   ->   { markets, pusd, preparing }
 */
export async function GET(request: Request) {
  if (!(await accountFor(request))) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  return NextResponse.json(await predictState(), { headers: NO_STORE });
}
