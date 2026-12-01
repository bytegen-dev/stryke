import { NextResponse } from "next/server";
import { ghostEnabled } from "@/lib/ghost/relayer.ts";

/** Whether network fees can be covered for a transfer. `GET`: `{ "enabled": true | false }`. Nothing else is told. */
export async function GET() {
  return NextResponse.json({ enabled: ghostEnabled() }, { headers: { "cache-control": "no-store" } });
}
