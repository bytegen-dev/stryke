import type { LiveFill } from "./hyperliquid.ts";
import type { PerpMarket } from "./markets.ts";
import { MIN_NOTIONAL } from "./paper.ts";

/**
 * Copy trading's rules, as plain logic with no network and no clock. A copy follows one Hyperliquid account (the lead). Each fill the lead makes becomes zero, one or two
 * orders on the follower's account, sized from the settings of the copy. Opens are sized by the lead's account against the amount set aside; closes close the same share of
 * the follower's position as the fill closed of the lead's.
 */

export type CopyMode = "live" | "demo";
/** How a lead's opening is sized: `ratio` copies the lead's size scaled by (amount / the lead's account value), `fixed` puts the same margin into each lead order. */
export type CopySizing = "ratio" | "fixed";

export interface CopySettings {
  sizing: CopySizing;
  /** Ratio: the dollars set aside (the share of the lead's account that is copied is this over the lead's account value, at most all of it). Fixed: the margin for each lead order. */
  amount: number;
  /** The leverage used on a new position, cut down to the market's highest. A position already open keeps its own. */
  leverage: number;
  /** The most margin one copied entry may put in, in dollars. */
  maxEntry: number;
  /** Markets never to open. Closes on them are still copied. */
  skip: string[];
}

export const MIN_AMOUNT = 10;
export const DEFAULT_LEVERAGE = 5;

export type CopyOrder = { action: "open"; market: string; side: "long" | "short"; margin: number; leverage: number } | { action: "close"; market: string; fraction: number };

/** Reasons a fill is passed over that are not worth a record or a notification: they happen all the time (a market maker's dust, a close of something we never held). */
export const QUIET_SKIPS = ["Not a perps trade.", "Nothing to copy.", "Nothing to copy at that size.", "Too small to copy.", "Part of an order already copied."];

export type Decision = { orders: CopyOrder[]; skipped: string | null };

/** The side a fill's direction opens or closes, or null for anything that is not a perps long or short ("Buy" and "Sell" on spot, and so on). */
export function readDir(dir: string): { closes: "long" | "short" | null; opens: "long" | "short" | null } | null {
  switch (dir) {
    case "Open Long":
      return { closes: null, opens: "long" };
    case "Open Short":
      return { closes: null, opens: "short" };
    case "Close Long":
      return { closes: "long", opens: null };
    case "Close Short":
      return { closes: "short", opens: null };
    case "Long > Short":
      return { closes: "long", opens: "short" };
    case "Short > Long":
      return { closes: "short", opens: "long" };
    default:
      return null;
  }
}

/**
 * What to do for one fill of the lead. `leadValue` is the lead's account value now, `markets` the markets we can trade, `held` the side we hold on this market now (or
 * null). `firstOfOrder` is whether this is the first fill of its lead order, which a fixed-margin copy needs (one copy per order, however many fills it has).
 */
export function decide(fill: LiveFill, leadValue: number, s: CopySettings, markets: Map<string, PerpMarket>, held: "long" | "short" | null, firstOfOrder: boolean): Decision {
  const dir = readDir(fill.dir);
  if (!dir) return { orders: [], skipped: "Not a perps trade." };
  const m = markets.get(fill.coin);
  if (!m) return { orders: [], skipped: `${fill.coin} isn't a market we can trade.` };
  const orders: CopyOrder[] = [];
  let openSize = fill.size;
  // A flip closes what we hold first, so the other side is opened from nothing.
  let holding = held;

  if (dir.closes) {
    const before = Math.abs(fill.startPosition);
    const closed = dir.opens ? Math.min(before, fill.size) : fill.size;
    if (before > 0 && held === dir.closes) {
      orders.push({ action: "close", market: m.name, fraction: Math.min(1, closed / before) });
      if (dir.opens) holding = null;
    }
    openSize = Math.max(0, fill.size - closed);
  }

  if (dir.opens && openSize > 0) {
    const reason = openReason(m, dir.opens, s, holding);
    if (reason) return { orders, skipped: reason };
    if (s.sizing === "fixed" && !firstOfOrder && !dir.closes) return { orders, skipped: "Part of an order already copied." };
    const notional = openSize * fill.px;
    const share = leadValue > 0 ? Math.min(1, s.amount / leadValue) : 0;
    const leverage = Math.max(1, Math.min(Math.round(s.leverage), m.maxLeverage));
    const wanted = s.sizing === "fixed" ? s.amount : (notional * share) / leverage;
    const margin = Math.min(wanted, s.maxEntry);
    if (!(margin > 0)) return { orders, skipped: "Nothing to copy at that size." };
    // Below the smallest position a market takes, the order would only fail.
    if (margin * leverage < MIN_NOTIONAL) return { orders, skipped: "Too small to copy." };
    orders.push({ action: "open", market: m.name, side: dir.opens, margin, leverage });
  }
  return { orders, skipped: orders.length === 0 ? "Nothing to copy." : null };
}

function openReason(m: PerpMarket, side: "long" | "short", s: CopySettings, held: "long" | "short" | null): string | null {
  if (s.skip.includes(m.name) || s.skip.includes(m.symbol)) return `${m.symbol} is on your list of markets not to open.`;
  if (held && held !== side) return `You hold a ${m.symbol} ${held}.`;
  return null;
}

/** Reads the settings a person sent for a copy, or an error in words. Numbers are bounded; anything missing takes its default. */
export function parseSettings(body: unknown): { ok: true; value: CopySettings } | { ok: false; error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const sizing: CopySizing = b.sizing === "fixed" ? "fixed" : "ratio";
  const amount = Number(b.amount);
  if (!Number.isFinite(amount) || amount < MIN_AMOUNT) return { ok: false, error: `Set aside at least $${MIN_AMOUNT}.` };
  if (amount > 10_000_000) return { ok: false, error: "That amount is too large." };
  const leverage = b.leverage === undefined ? DEFAULT_LEVERAGE : Number(b.leverage);
  if (!Number.isInteger(leverage) || leverage < 1 || leverage > 50) return { ok: false, error: "Leverage is a whole number from 1x to 50x." };
  const maxEntry = b.maxEntry === undefined || b.maxEntry === null || b.maxEntry === "" ? amount : Number(b.maxEntry);
  if (!Number.isFinite(maxEntry) || maxEntry < MIN_AMOUNT) return { ok: false, error: `The most for one entry is at least $${MIN_AMOUNT}.` };
  const skip = Array.isArray(b.skip) ? b.skip.filter((x): x is string => typeof x === "string").map((x) => x.trim().slice(0, 30)).filter(Boolean).slice(0, 30) : [];
  return { ok: true, value: { sizing, amount, leverage, maxEntry, skip } };
}
