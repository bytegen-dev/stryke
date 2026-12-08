import { createHash } from "node:crypto";
import { getAddressDecoder } from "@solana/kit";
import { CUSTODY, JLP_POOL, LIVE_MARKETS, USD_UNIT, type LiveMarket, type LiveSide } from "./jupiterLive.ts";

/**
 * Jupiter has no leaderboard of its own to read, but every trader's positions are public accounts on the chain: each holds its owner, side, size and the profit or loss it
 * has realised. A trader is ranked here by the realised result of the positions they changed lately, so the list is the traders who are active now and doing well, not
 * everyone who ever traded. It is a realised result: it leaves out fees and borrow charges, and says nothing about what a trader will do next.
 */

/** The window of positions read: how many seconds back a position must have changed. */
export const ACTIVE_SECONDS = 7 * 24 * 3600;
/** The windows the list can be ranked over, in seconds. */
export const WINDOW_SECONDS = { day: 24 * 3600, week: 7 * 24 * 3600, month: 30 * 24 * 3600 } as const;
export type JupWindow = keyof typeof WINDOW_SECONDS;
export const JUP_WINDOWS = Object.keys(WINDOW_SECONDS) as JupWindow[];
/** A trader needs at least this many dollars of size traded in the window to be listed, so a single tiny trade doesn't top the list. */
export const MIN_SIZE_USD = 200;

/** The part of a Position account that is read: from the owner (byte 8) on to the end of the realised result. */
export const SLICE = { offset: 8, length: 177 } as const;
export const POSITION_DISCRIMINATOR = createHash("sha256").update("account:Position").digest().subarray(0, 8);

const dec = getAddressDecoder();
const key = (d: Buffer, at: number) => dec.decode(d.subarray(at, at + 32));
const CUSTODY_MARKET = new Map<string, LiveMarket>(LIVE_MARKETS.map((m) => [CUSTODY[m].custody, m]));

export interface ReadPosition {
  owner: string;
  market: LiveMarket;
  side: LiveSide;
  sizeUsd: number;
  collateralUsd: number;
  realisedUsd: number;
  updatedAt: number;
}

/** One account's slice (owner at 0) as a position, or null when it is in another pool or market. */
export function parseSlice(data: Uint8Array): ReadPosition | null {
  if (data.length < SLICE.length) return null;
  const d = Buffer.from(data);
  if (key(d, 32) !== JLP_POOL) return null;
  const market = CUSTODY_MARKET.get(key(d, 64));
  const side = d[144] === 1 ? "long" : d[144] === 2 ? "short" : null;
  if (!market || !side) return null;
  return {
    owner: key(d, 0),
    market,
    side,
    sizeUsd: Number(d.readBigUInt64LE(153 - SLICE.offset)) / USD_UNIT,
    collateralUsd: Number(d.readBigUInt64LE(161 - SLICE.offset)) / USD_UNIT,
    realisedUsd: Number(d.readBigInt64LE(169 - SLICE.offset)) / USD_UNIT,
    updatedAt: Number(d.readBigInt64LE(136 - SLICE.offset)),
  };
}

/** The two bytes (little endian) of an update time that change every 65,536 seconds: what the node is asked to match to find positions changed in that stretch. */
export function timeBuckets(now: number, seconds = ACTIVE_SECONDS): { bucket: number; bytes: Uint8Array }[] {
  const out: { bucket: number; bytes: Uint8Array }[] = [];
  for (let b = Math.floor((now - seconds) / 65536); b <= Math.floor(now / 65536); b++) out.push({ bucket: b, bytes: Uint8Array.of(b & 255, (b >> 8) & 255) });
  return out;
}

export interface JupTrader {
  address: string;
  /** What the positions changed in the window have realised, in dollars. */
  realisedUsd: number;
  /** The size currently open, in dollars. */
  openUsd: number;
  /** What is open now. */
  open: { market: LiveMarket; side: LiveSide; sizeUsd: number }[];
  /** How many positions changed in the window. */
  positions: number;
  /** The positions changed lately, newest first: what each realised so far (a position keeps one running figure) and when it last changed. */
  recent: { market: LiveMarket; side: LiveSide; sizeUsd: number; realisedUsd: number; updatedAt: number }[];
}

/** Groups positions by owner and ranks the owners by what they realised, best first. Owners who traded too little, or lost, are left out. */
export function rankJupiterTraders(list: ReadPosition[], o: { now: number; limit?: number; seconds?: number }): JupTrader[] {
  const since = o.now - (o.seconds ?? ACTIVE_SECONDS);
  const by = new Map<string, { realised: number; traded: number; open: JupTrader["open"]; n: number; recent: JupTrader["recent"] }>();
  for (const p of list) {
    if (p.updatedAt < since) continue;
    const t = by.get(p.owner) ?? { realised: 0, traded: 0, open: [], n: 0, recent: [] };
    t.recent.push({ market: p.market, side: p.side, sizeUsd: p.sizeUsd, realisedUsd: p.realisedUsd, updatedAt: p.updatedAt });
    t.realised += p.realisedUsd;
    t.traded += Math.max(p.sizeUsd, p.collateralUsd);
    t.n += 1;
    if (p.sizeUsd > 0) t.open.push({ market: p.market, side: p.side, sizeUsd: p.sizeUsd });
    by.set(p.owner, t);
  }
  return [...by]
    .filter(([, t]) => t.realised > 0 && t.traded + t.realised >= MIN_SIZE_USD)
    .map(([address, t]): JupTrader => ({ address, realisedUsd: t.realised, openUsd: t.open.reduce((s, x) => s + x.sizeUsd, 0), open: t.open, positions: t.n, recent: t.recent.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8) }))
    .sort((a, b) => b.realisedUsd - a.realisedUsd)
    .slice(0, o.limit ?? 50);
}
