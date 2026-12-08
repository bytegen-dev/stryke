import type { LiveMarket, LiveSide } from "./jupiterLive.ts";

/**
 * Copying a Jupiter trader on the demo account. A copy never touches the lead's money: it only watches the lead's positions on the chain and, when the lead opens one,
 * opens the same market and side on the follower's demo account, with a fixed amount of margin; when the lead closes it, the follower's closes too. Positions the lead
 * already had when the copy began are not copied.
 */

export const MIN_COPY_AMOUNT = 10;
export const MAX_COPY_AMOUNT = 5000;
export const MAX_FOLLOWS = 5;
/** The most leverage a copy uses, whatever the lead uses. */
export const COPY_LEVERAGES = [1, 2, 3, 5, 10] as const;

export interface LeadPosition {
  market: LiveMarket;
  side: LiveSide;
  sizeUsd: number;
  collateralUsd: number;
}

export type FollowMode = "copy" | "watch";

export interface JupSub {
  lead: string;
  /** `copy` mirrors the lead on the demo account; `watch` only tells the person when the lead opens or closes a position. */
  mode: FollowMode;
  /** Margin put into each copied position, in demo dollars (0 when only watching). */
  amount: number;
  /** The most leverage a copy uses. */
  maxLeverage: number;
  startedAt: number;
  /** The positions the lead held at the last look (`market:side`), or null before the first look. */
  seen: string[] | null;
  /** The follower's position opened for each of the lead's (`market:side` to position id). */
  held: Record<string, string>;
  checkedAt: number;
}

export const keyOf = (p: Pick<LeadPosition, "market" | "side">) => `${p.market}:${p.side}`;
const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** The follows as kept, with anything not valid dropped. */
export function parseSubs(raw: unknown): JupSub[] {
  if (!Array.isArray(raw)) return [];
  const out: JupSub[] = [];
  for (const s of raw as Partial<JupSub>[]) {
    if (!s || typeof s.lead !== "string" || !SOLANA_ADDRESS.test(s.lead)) continue;
    const mode: FollowMode = s.mode === "watch" ? "watch" : "copy";
    if (mode === "copy" && (typeof s.amount !== "number" || !(s.amount >= MIN_COPY_AMOUNT) || s.amount > MAX_COPY_AMOUNT)) continue;
    const held: Record<string, string> = {};
    if (s.held && typeof s.held === "object") for (const [k, v] of Object.entries(s.held)) if (typeof v === "string") held[k] = v;
    out.push({
      lead: s.lead,
      mode,
      amount: mode === "watch" ? 0 : (s.amount as number),
      maxLeverage: typeof s.maxLeverage === "number" && s.maxLeverage >= 1 ? Math.floor(s.maxLeverage) : 5,
      startedAt: typeof s.startedAt === "number" ? s.startedAt : 0,
      seen: Array.isArray(s.seen) ? s.seen.filter((k): k is string => typeof k === "string") : null,
      held,
      checkedAt: typeof s.checkedAt === "number" ? s.checkedAt : 0,
    });
  }
  return out.slice(0, MAX_FOLLOWS);
}

export interface CopyPlan {
  /** The lead's positions to open on the follower's account. */
  opens: LeadPosition[];
  /** The `market:side` keys the lead closed, to close on the follower's account. */
  closes: string[];
}

/** What to do after a look at the lead's positions: the first look only records what is there, so nothing already open is copied. */
export function planCopy(sub: Pick<JupSub, "seen">, now: LeadPosition[]): CopyPlan {
  const open = now.filter((p) => p.sizeUsd > 0);
  if (sub.seen === null) return { opens: [], closes: [] };
  const had = new Set(sub.seen);
  const keys = new Set(open.map(keyOf));
  return { opens: open.filter((p) => !had.has(keyOf(p))), closes: sub.seen.filter((k) => !keys.has(k)) };
}

/** The leverage a copy uses: the lead's, rounded, within what the follower allowed and the market allows. */
export function copyLeverage(lead: LeadPosition, maxLeverage: number, marketMax: number): number {
  const theirs = Math.max(1, Math.round(lead.sizeUsd / Math.max(lead.collateralUsd, 1e-9)));
  return Math.max(1, Math.min(theirs, maxLeverage, marketMax));
}

/** Something a watched trader did, to tell the person once. */
export interface WatchEvent {
  key: string;
  lead: string;
  action: "opened" | "closed";
  market: LiveMarket;
  side: LiveSide;
  sizeUsd: number;
  at: number;
}
