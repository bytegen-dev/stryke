import { CHAINS, type ChainId } from "../chain/chains.ts";

/** Token search on Solana (or on the EVM chains asked for): DexScreener's search results grouped into tokens. Pure parsing, safe to import anywhere. The idea and most of the rules are Replay's (../dca-checker/src/lib/tokenSearch.ts). */

export interface TokenHit {
  /** The token's mint address (its contract address on an EVM chain). */
  mint: string;
  /** The chain it is on. */
  chain: ChainId;
  name: string;
  symbol: string;
  logo: string | null;
  priceUsd: number | null;
  marketCap: number | null;
  /** Summed over the token's pools in the results. */
  liquidityUsd: number;
  volume24h: number;
}

export interface DexSearchPair {
  chainId?: string;
  baseToken?: { address?: string; name?: string; symbol?: string };
  priceUsd?: string | number;
  marketCap?: number;
  liquidity?: { usd?: number };
  volume?: { h24?: number };
  info?: { imageUrl?: string };
}

/** Pools smaller than this are dust or abandoned launches: hidden from search, still reachable by pasting the address. */
export const MIN_LIQUIDITY_USD = 500;
export const MAX_HITS = 20;

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
/** Whether text is a Solana address (a wallet or a token mint look the same). */
export const isMint = (s: string) => MINT.test(s.trim());
const EVM = /^0x[0-9a-fA-F]{40}$/;
/** Whether text is an EVM contract address. */
export const isEvm = (s: string) => EVM.test(s.trim());

const clip = (s: unknown, n: number) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, n) : "");
export const httpsUrl = (u: unknown): string | null => (typeof u === "string" && /^https:\/\//i.test(u.trim()) ? u.trim() : null);

/** 0 exact ticker or name, 1 starts with it, 2 contains it, 3 no match. */
function relevance(h: { name: string; symbol: string }, q: string): number {
  const sym = h.symbol.toLowerCase();
  const name = h.name.toLowerCase();
  if (sym === q || name === q) return 0;
  if (sym.startsWith(q) || name.startsWith(q) || name.split(/\s+/).some((w) => w.startsWith(q))) return 1;
  if (sym.includes(q) || name.includes(q)) return 2;
  return 3;
}

/**
 * Groups search pairs into Solana tokens (one per mint), sums their liquidity and volume, keeps the logo and price from the deepest pool, and returns the best matches
 * first, then the most liquid. Only the chains named (Solana unless said) are kept; the same address on two chains is two tokens.
 */
export function parseSearch(pairs: DexSearchPair[] | null | undefined, query = "", chains: ChainId[] = ["solana"]): TokenHit[] {
  const byMint = new Map<string, TokenHit & { depth: number }>();
  const ours = new Map<string, ChainId>();
  for (const id of chains) ours.set(CHAINS[id].dexScreener ?? id, id);
  for (const p of pairs ?? []) {
    const address = p.baseToken?.address?.trim();
    const chain = p.chainId ? ours.get(p.chainId) : undefined;
    if (!chain || !address || !(chain === "solana" ? MINT.test(address) : EVM.test(address))) continue;
    const mint = chain === "solana" ? address : address.toLowerCase();
    const id = `${chain}:${mint}`;
    const liq = p.liquidity?.usd ?? 0;
    const price = Number(p.priceUsd);
    const cur = byMint.get(id);
    if (!cur) {
      byMint.set(id, {
        mint,
        chain,
        name: clip(p.baseToken?.name, 60) || clip(p.baseToken?.symbol, 20) || "Unknown",
        symbol: clip(p.baseToken?.symbol, 20),
        logo: httpsUrl(p.info?.imageUrl),
        priceUsd: Number.isFinite(price) && price > 0 ? price : null,
        marketCap: p.marketCap && p.marketCap > 0 ? p.marketCap : null,
        liquidityUsd: liq,
        volume24h: p.volume?.h24 ?? 0,
        depth: liq,
      });
      continue;
    }
    cur.liquidityUsd += liq;
    cur.volume24h += p.volume?.h24 ?? 0;
    if (p.marketCap && p.marketCap > (cur.marketCap ?? 0)) cur.marketCap = p.marketCap;
    if (liq > cur.depth) {
      cur.depth = liq;
      if (Number.isFinite(price) && price > 0) cur.priceUsd = price;
    }
    cur.logo ??= httpsUrl(p.info?.imageUrl);
  }
  const q = query.trim().toLowerCase();
  const byAddress = isMint(query) || isEvm(query);
  return [...byMint.values()]
    .map((h) => ({ h, rank: byAddress || !q ? 0 : relevance(h, q) }))
    // DexScreener also matches on pool names and quote tokens: a hit whose own name and ticker do not match is noise.
    .filter(({ h, rank }) => rank < 3 && (byAddress || h.liquidityUsd >= MIN_LIQUIDITY_USD))
    .sort((a, b) => a.rank - b.rank || b.h.liquidityUsd - a.h.liquidityUsd)
    .slice(0, MAX_HITS)
    .map(({ h }) => ({ mint: h.mint, chain: h.chain, name: h.name, symbol: h.symbol, logo: h.logo, priceUsd: h.priceUsd, marketCap: h.marketCap, liquidityUsd: h.liquidityUsd, volume24h: h.volume24h }));
}
