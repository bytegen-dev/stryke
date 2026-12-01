import { proxySolanaRpc } from "@/lib/server/solanaRpcProxy.ts";

/** Authenticated, method-limited Solana mainnet RPC proxy; provider credentials stay on the server. */
export async function POST(request: Request) {
  return proxySolanaRpc(request, "mainnet");
}
