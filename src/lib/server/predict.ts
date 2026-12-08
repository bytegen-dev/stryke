import { address, createSolanaRpc, type KeyPairSigner } from "@solana/kit";
import { solanaScanEndpoint } from "../chain/solanaRpc.ts";
import { ensureMarket, ensureMint, listMarkets, mintPusd, pusdBalance, pusdSigner, relayerFromEnv, type Chain } from "./predictChain.ts";
import { polymarketMarkets } from "./polymarket.ts";
import { rpcEndpoint } from "./solanaRpcProxy.ts";
import { FAUCET_PUSD, MARKET_ID_BASE } from "../predict/program.ts";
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

let cache: { at: number; markets: PredictMarket[] } | null = null;
const CACHE_MS = 8_000;

export interface PredictState {
  /** Polymarket's questions, each with its practice pool on the chain when someone has opened one. */
  markets: PredictMarket[];
  /** The pUSD token's address, when the chain side is set up. */
  pusd: string | null;
  /** Kept so older clients keep working: nothing is opened in the background any more. */
  preparing: boolean;
}

/** Polymarket's open questions, with the chain's own chance, depth and token addresses for those that have a practice pool. Read now (kept a few seconds). */
export async function predictState(now: number = Math.floor(Date.now() / 1000)): Promise<PredictState> {
  const catalog = [...STRYKE, ...(await polymarketMarkets(now))];
  const ctx = await context();
  if (!ctx) return { markets: catalog, pusd: null, preparing: false };
  if (!cache || Date.now() - cache.at > CACHE_MS) {
    try {
      const defs = new Map(catalog.map((m) => [m.id, m]));
      const pools = await listMarkets(createSolanaRpc(solanaScanEndpoint("devnet")) as Chain, ctx.relayer.address, now, defs);
      const byId = new Map(pools.map((m) => [m.id, m]));
      cache = { at: Date.now(), markets: [...catalog.map((m) => byId.get(m.id) ?? m), ...pools.filter((m) => !defs.has(m.id))] };
    } catch (e) {
      console.error("predict: could not read the markets:", e instanceof Error ? e.message : "unknown error");
      return { markets: catalog, pusd: ctx.mint.address, preparing: false };
    }
  }
  return { markets: cache.markets, pusd: ctx.mint.address, preparing: false };
}

/** The app's own markets (Stryke's), each at its number on the program; they have no `source`. */
const STRYKE: PredictMarket[] = PREDICT_DEFS.map((d, i) => ({ ...d, id: String(MARKET_ID_BASE + BigInt(i)) }));

const opening = new Map<string, Promise<void>>();

/** Opens a practice pool on the chain for a Polymarket question, at its odds now, if there is none yet. Returns false when the question is not one the app lists or the chain side is off. */
export async function openMarket(id: string): Promise<"opened" | "unknown" | "off" | "failed"> {
  const now = Math.floor(Date.now() / 1000);
  const market = (await polymarketMarkets(now)).find((m) => m.id === id);
  if (!market || market.end <= now + 86_400) return "unknown";
  const ctx = await context();
  if (!ctx) return "off";
  const running = opening.get(id) ?? (async () => {
    await ensureMint(ctx.rpc, ctx.relayer, ctx.mint);
    await ensureMarket(ctx.rpc, ctx.relayer, ctx.mint.address, { question: market.question, end: market.end, chance: market.chance }, BigInt(id));
  })();
  opening.set(id, running);
  try {
    await running;
    cache = null;
    return "opened";
  } catch (e) {
    console.error("predict: could not open a market:", e instanceof Error ? e.message : "unknown error");
    return "failed";
  } finally {
    opening.delete(id);
  }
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
