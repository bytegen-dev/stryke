import { proxySolanaRpc } from "@/lib/server/solanaRpcProxy.ts";

/** The same limited, authenticated proxy for devnet, where the paper trading program runs. */
export async function POST(request: Request) {
  return proxySolanaRpc(request, "devnet");
}
