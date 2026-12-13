/**
 * Movers: small Solana coins that are being traded right now, from CoinGecko's on-chain data (the pool Megafilter, a paid-plan endpoint). Three size tiers, each with a
 * liquidity floor so a coin that cannot be sold again is left out. The size is the fully diluted value: a market cap is usually not known for a coin this new.
 */

import type { Safety } from "../safety/safety.ts";

export const TIERS = {
  low: { min: 2_000, max: 15_000, liquidity: 3_000 },
  mid: { min: 50_000, max: 150_000, liquidity: 10_000 },
  high: { min: 150_000, max: 1_000_000, liquidity: 25_000 },
} as const;
export type Tier = keyof typeof TIERS;
export const SORTS = { hot: "h1_trending", new: "pool_created_at_desc" } as const;
export type Sort = keyof typeof SORTS;

export const WINDOWS = ["m5", "h1", "h6", "h24"] as const;
export type Window = (typeof WINDOWS)[number];

export interface Mover {
  mint: string;
  pool: string;
  symbol: string;
  name: string;
  /** The coin's own picture, when its data has one (https only). */
  logo: string | null;
  /** Set by the server; a dangerous coin is left out before it gets here. */
  safety?: Safety;
  fdvUsd: number;
  liquidityUsd: number;
  createdAt: number | null;
  /** The last hour. */
  buys: number;
  sells: number;
  buyers: number;
  sellers: number;
  volumeUsd: number;
  changePct: number | null;
  /** The price change over each window, in percent; null where the data has none. */
  changes: Record<Window, number | null>;
}

export const moversPath = (tier: Tier, sort: Sort): string => {
  const t = TIERS[tier];
  return `/onchain/pools/megafilter?networks=solana&fdv_usd_min=${t.min}&fdv_usd_max=${t.max}&reserve_in_usd_min=${t.liquidity}&sort=${SORTS[sort]}&include=base_token`;
};

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const num = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);
/** A coin's own name and ticker are anyone's text: kept short and on one line, with nothing that changes how text reads. */
const label = (v: unknown, max: number): string => String(v ?? "").replace(/[\p{Cc}\p{Cf}<>]/gu, "").replace(/\s+/g, " ").trim().slice(0, max);
const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** The answer as rows, one per coin (its first pool: the list is already in the asked order). Anything without a sound address or numbers is left out. */
export function parseMovers(body: unknown): Mover[] {
  const b = obj(body);
  const tokens = new Map((Array.isArray(b.included) ? b.included : []).map((x) => [String(obj(x).id), obj(obj(x).attributes)]));
  const seen = new Set<string>();
  const out: Mover[] = [];
  for (const row of Array.isArray(b.data) ? b.data : []) {
    const a = obj(obj(row).attributes);
    const token = tokens.get(String(obj(obj(obj(obj(row).relationships).base_token).data).id));
    const mint = String(token?.address ?? "");
    if (!token || !MINT.test(mint) || seen.has(mint)) continue;
    const fdvUsd = num(a.fdv_usd);
    const liquidityUsd = num(a.reserve_in_usd);
    if (fdvUsd <= 0 || liquidityUsd <= 0) continue;
    seen.add(mint);
    const h1 = obj(obj(a.transactions).h1);
    const percents = obj(a.price_change_percentage);
    const changes = Object.fromEntries(WINDOWS.map((w) => [w, percents[w] === undefined || percents[w] === null ? null : num(percents[w])])) as Mover["changes"];
    const created = Date.parse(String(a.pool_created_at ?? ""));
    out.push({
      mint,
      pool: String(a.address ?? ""),
      symbol: label(token.symbol, 16) || mint.slice(0, 4),
      name: label(token.name, 40),
      logo: /^https:\/\//.test(String(token.image_url ?? "")) ? String(token.image_url) : null,
      fdvUsd,
      liquidityUsd,
      createdAt: Number.isFinite(created) ? created : null,
      buys: num(h1.buys),
      sells: num(h1.sells),
      buyers: num(h1.buyers),
      sellers: num(h1.sellers),
      volumeUsd: num(obj(a.volume_usd).h1),
      changePct: changes.h1,
      changes,
    });
  }
  return out;
}

/** What the CoTrader is asked about one coin. The coin is named by its address: a ticker is not unique. */
export const moverAsk = (m: Mover): string =>
  `Look at this Solana coin for me: ${m.symbol} (${m.mint}). Fully diluted value $${Math.round(m.fdvUsd)}, liquidity $${Math.round(m.liquidityUsd)}, last hour ${m.buys} buys and ${m.sells} sells from ${m.buyers} buyers and ${m.sellers} sellers. What stands out, and what are the risks?`;

/** How the cards on screen are ordered and narrowed. "rank" keeps the order the list came in (Hot or New). */
export const ORDERS = ["rank", "change", "volume", "liquidity", "value"] as const;
export type Order = (typeof ORDERS)[number];
export const MOVES = ["any", "up", "down"] as const;
export type Move = (typeof MOVES)[number];
export const FLOWS = ["any", "buys", "sells"] as const;
export type Flow = (typeof FLOWS)[number];

const ORDER_BY: Record<Exclude<Order, "rank">, (m: Mover) => number> = {
  change: (m) => m.changePct ?? -Infinity,
  volume: (m) => m.volumeUsd,
  liquidity: (m) => m.liquidityUsd,
  value: (m) => m.fdvUsd,
};

/** The coins to show: narrowed by the last hour's price move and by which side traded more, then ordered, highest first. */
export function viewMovers(rows: Mover[], order: Order, move: Move, flow: Flow, query = ""): Mover[] {
  const q = query.trim().toLowerCase();
  const kept = rows.filter((m) => (!q || m.symbol.toLowerCase().includes(q) || m.name.toLowerCase().includes(q) || m.mint.toLowerCase() === q) && (move === "any" || (m.changePct !== null && (move === "up" ? m.changePct > 0 : m.changePct < 0))) && (flow === "any" || (flow === "buys" ? m.buys > m.sells : m.sells > m.buys)));
  return order === "rank" ? kept : kept.sort((a, b) => ORDER_BY[order](b) - ORDER_BY[order](a));
}
