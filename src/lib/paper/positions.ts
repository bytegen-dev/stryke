import type { ChainId } from "../chain/chains.ts";
import type { PositionView } from "../watch/types.ts";
import { PRICE_SCALE, SIZE_SCALE, usd } from "./program.ts";
import { rawToWhole } from "./trade.ts";

/** A token held in the demo account, as the program keeps it. */
export interface DemoHolding {
  /** The token's address on its chain: a Solana mint, or an EVM token's (lowercase) address. */
  mint: string;
  chain: ChainId;
  /** In the token's smallest unit. */
  amount: bigint;
  /** What it cost, in dollars with 6 decimals. */
  cost: bigint;
  /** Seconds since 1970. */
  openedAt: number;
  decimals: number;
}

/** A take profit: close `fraction` (of the size it opened with) at `px` dollars. */
export interface DemoTrim {
  px: number;
  fraction: number;
}

/** An open perp position in the demo account, in plain numbers (dollars and coins). */
export interface DemoPerp {
  market: string;
  side: "long" | "short";
  leverage: number;
  szDecimals: number;
  maintenanceRate: number;
  size: number;
  sizeAtOpen: number;
  entryPx: number;
  marginIn: number;
  margin: number;
  openFee: number;
  funding: number;
  stopPx: number | null;
  trims: DemoTrim[];
  openedAt: number;
  fundingAt: number;
}

/** A demo account as read from the chain. */
export interface PaperAccountView {
  address: string;
  /** Dollars not in a holding or behind a position, with 6 decimals. */
  /** Spot dollars, with 6 decimals. */
  balance: bigint;
  /** Perps dollars, with 6 decimals: a balance of their own, apart from spot. */
  perpBalance: bigint;
  tradeCount: bigint;
  keeperCount: bigint;
  resetCount: number;
  holdings: DemoHolding[];
  perps: DemoPerp[];
}

/** A perp position from the program's whole numbers. */
export function perpFromChain(p: { market: string; side: number; leverage: number; szDecimals: number; maintenancePpm: number; size: bigint; sizeAtOpen: bigint; entryPx: bigint; marginIn: bigint; margin: bigint; openFee: bigint; funding: bigint; stopPx: bigint; trims: { px: bigint; fractionBps: number }[]; openedAt: bigint; fundingAt: bigint }): DemoPerp {
  const px = (v: bigint) => Number(v) / PRICE_SCALE;
  return {
    market: p.market,
    side: p.side === 0 ? "long" : "short",
    leverage: p.leverage,
    szDecimals: p.szDecimals,
    maintenanceRate: p.maintenancePpm / 1_000_000,
    size: Number(p.size) / SIZE_SCALE,
    sizeAtOpen: Number(p.sizeAtOpen) / SIZE_SCALE,
    entryPx: px(p.entryPx),
    marginIn: usd(p.marginIn),
    margin: usd(p.margin),
    openFee: usd(p.openFee),
    funding: usd(p.funding),
    stopPx: p.stopPx === 0n ? null : px(p.stopPx),
    trims: p.trims.map((t) => ({ px: px(t.px), fraction: t.fractionBps / 10_000 })),
    openedAt: Number(p.openedAt),
    fundingAt: Number(p.fundingAt),
  };
}

/** The holdings as the open positions the rest of the app shows: whole tokens, what they cost and what they are worth now, in dollars. */
export function paperPositions(holdings: DemoHolding[], priceUsdOf: (mint: string) => number | null): (PositionView & { unit: "USD" })[] {
  return holdings.map((h) => {
    const tokens = rawToWhole(h.amount, h.decimals);
    const cost = usd(h.cost);
    const price = priceUsdOf(h.mint);
    const value = price === null ? null : tokens * price;
    return { mint: h.mint, tokens, cost, openedAt: h.openedAt, free: false, value, gainPct: value !== null && cost > 0 ? ((value - cost) / cost) * 100 : null, unit: "USD" as const };
  });
}

/** A demo account not opened yet, as it will be once it is: the starting balance and nothing held or open. The first order opens it in the same transaction. */
export const unopenedAccount = (address: string): PaperAccountView => ({ address, balance: 10_000_000_000n, perpBalance: 10_000_000_000n, tradeCount: 0n, keeperCount: 0n, resetCount: 0, holdings: [], perps: [] });
