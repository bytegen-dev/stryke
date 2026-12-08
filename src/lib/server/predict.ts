import { address, createSolanaRpc, type KeyPairSigner } from "@solana/kit";
import { solanaScanEndpoint } from "../chain/solanaRpc.ts";
import { ensureMarket, ensureMint, listMarkets, mintPusd, pusdBalance, pusdSigner, relayerFromEnv, type Chain } from "./predictChain.ts";
import { rpcEndpoint } from "./solanaRpcProxy.ts";
import { FAUCET_PUSD } from "../predict/program.ts";
import { PREDICT_DEFS } from "../predict/defs.ts";
import type { PredictMarket } from "../predict/markets.ts";

interface Ctx {
  rpc: Chain;
  relayer: KeyPairSigner;
  mint: KeyPairSigner;
}

/** The chain, the relayer and the pUSD mint; null when the server has no relayer key (Predict then stays practice only). */
async function context(): Promise<Ctx | null> {
  const relayer = await relayerFromEnv();
  if (!relayer) return null;
  const seed = Buffer.from((process.env.PAPER_RELAYER_SEED ?? "").trim(), "base64");
  const rpc = createSolanaRpc(rpcEndpoint("devnet")) as Chain;
  return { rpc, relayer, mint: await pusdSigner(relayer, new Uint8Array(seed)) };
}

let opening: Promise<void> | null = null;
let openedAt = 0;
const RETRY_MS = 120_000;

/** Makes the pUSD token and each market that is not there yet, once at a time, and tries again later if something failed (the relayer may be out of test SOL). */
function open(ctx: Ctx): void {
  if (opening || Date.now() - openedAt < RETRY_MS) return;
  openedAt = Date.now();
  opening = (async () => {
    await ensureMint(ctx.rpc, ctx.relayer, ctx.mint);
    for (let i = 0; i < PREDICT_DEFS.length; i++) await ensureMarket(ctx.rpc, ctx.relayer, ctx.mint.address, PREDICT_DEFS[i], i);
  })()
    .catch((e) => console.error("predict: could not open the markets:", e instanceof Error ? e.message : "unknown error"))
    .finally(() => {
      opening = null;
      cache = null;
    });
}

let cache: { at: number; markets: PredictMarket[] } | null = null;
const CACHE_MS = 8_000;

export interface PredictState {
  /** The markets on the chain; empty when none can be read. */
  markets: PredictMarket[];
  /** The pUSD token's address, when the chain side is set up. */
  pusd: string | null;
  /** Markets are still being opened. */
  preparing: boolean;
}

/** The app's markets on the chain, read now (kept a few seconds), and the rest opened in the background when some are missing. */
export async function predictState(now: number = Math.floor(Date.now() / 1000)): Promise<PredictState> {
  const ctx = await context();
  if (!ctx) return { markets: [], pusd: null, preparing: false };
  if (!cache || Date.now() - cache.at > CACHE_MS) {
    try {
      cache = { at: Date.now(), markets: await listMarkets(createSolanaRpc(solanaScanEndpoint("devnet")) as Chain, ctx.relayer.address, now) };
    } catch (e) {
      console.error("predict: could not read the markets:", e instanceof Error ? e.message : "unknown error");
      return { markets: [], pusd: ctx.mint.address, preparing: false };
    }
  }
  if (cache.markets.length < PREDICT_DEFS.length) open(ctx);
  return { markets: cache.markets, pusd: ctx.mint.address, preparing: opening !== null || cache.markets.length < PREDICT_DEFS.length };
}

/** Gives a wallet test pUSD, unless it holds plenty. Returns the dollars given, or why not. */
export async function faucet(wallet: string): Promise<{ ok: true; dollars: number } | { ok: false; reason: "off" | "enough" | "failed" }> {
  const ctx = await context();
  if (!ctx) return { ok: false, reason: "off" };
  try {
    await ensureMint(ctx.rpc, ctx.relayer, ctx.mint);
    const has = await pusdBalance(ctx.rpc, ctx.mint.address, address(wallet));
    if (has >= FAUCET_PUSD * 5) return { ok: false, reason: "enough" };
    await mintPusd(ctx.rpc, ctx.relayer, ctx.mint.address, address(wallet), FAUCET_PUSD);
    return { ok: true, dollars: FAUCET_PUSD };
  } catch (e) {
    console.error("predict: faucet failed:", e instanceof Error ? e.message : "unknown error");
    return { ok: false, reason: "failed" };
  }
}
