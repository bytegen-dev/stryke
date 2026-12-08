import { NextResponse } from "next/server";
import { hashSecret } from "@/lib/hash.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { callerIp } from "@/lib/server/auth.ts";
import { getBoard } from "@/lib/server/jupiterBoard.ts";

/**
 * Jupiter's most profitable active traders, read from the chain (see lib/perps/jupiterTraders.ts): the positions that changed in the last day, week or month, ranked by what they realised.
 *
 *   GET   ->   { windows: { day, week, month: JupTrader[] }, updatedAt }
 *
 * Read from the chain at most every half hour for everyone. 429 too many, 502 the chain can't be read and nothing is saved yet.
 */
export async function GET(request: Request) {
  const limit = await hitRateLimit(`jup-traders:${hashSecret(callerIp(request)).slice(0, 16)}`, 60, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429 });
  const board = await getBoard();
  if (!board) return NextResponse.json({ error: "Jupiter's traders can't be read right now. Try again in a moment." }, { status: 502 });
  return NextResponse.json(board, { headers: { "cache-control": "no-store" } });
}
