import type { Unit } from "./cotrader/rules.ts";
import type { ClosedPerp, PerpPosition } from "./perps/paper.ts";
import type { Closed, Opened, Row } from "./perps/tradeMarkers.ts";

/** The words a tooltip's rows are made of (the Perps texts in the person's language). */
export type FillWord = "fillSize" | "fillLeverage" | "fillMargin" | "fillResult" | "fillOpenLong" | "fillOpenShort" | "fillCloseLong" | "fillCloseShort" | "fillCost" | "fillTokens" | "fillPutIn" | "fillTookOut";
export type Say = (word: FillWord) => string;
export type Money = (amount: number, unit: Unit) => string;

/** A count of tokens in short form: 1.2M, 345K. */
export const compactCount = (n: number): string => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(n);

const signed = (n: number, text: string) => (n > 0 ? `+${text}` : text);

/** The squares for a perps market: the position's open and, for a finished one, its close, each with what the tooltip tells of it. */
export function perpFills(open: Pick<PerpPosition, "side" | "openedAt" | "entryPx" | "sizeAtOpen" | "symbol" | "leverage" | "marginIn">[], closed: Pick<ClosedPerp, "side" | "openedAt" | "closedAt" | "entryPx" | "exitPx" | "size" | "symbol" | "leverage" | "marginIn" | "pnl">[], say: Say, money: Money, size: (n: number) => string): { open: Opened[]; closed: Closed[] } {
  const opening = (p: { side: "long" | "short"; size: number; symbol: string; leverage: number; marginIn: number }): Row[] => [
    { label: "", value: say(p.side === "long" ? "fillOpenLong" : "fillOpenShort") },
    { label: say("fillSize"), value: `${size(p.size)} ${p.symbol}` },
    { label: say("fillLeverage"), value: `${p.leverage}x` },
    { label: say("fillMargin"), value: money(p.marginIn, "USD") },
  ];
  return {
    open: open.map((p) => ({ side: p.side, openedAt: p.openedAt, entryPx: p.entryPx, info: opening({ ...p, size: p.sizeAtOpen }) })),
    closed: closed.map((p) => ({
      side: p.side,
      openedAt: p.openedAt,
      closedAt: p.closedAt,
      entryPx: p.entryPx,
      exitPx: p.exitPx,
      info: opening(p),
      closeInfo: [
        { label: "", value: say(p.side === "long" ? "fillCloseLong" : "fillCloseShort") },
        { label: say("fillSize"), value: `${size(p.size)} ${p.symbol}` },
        { label: say("fillLeverage"), value: `${p.leverage}x` },
        { label: say("fillResult"), value: signed(p.pnl, money(p.pnl, "USD")) },
      ],
    })),
  };
}

/**
 * The squares for a token: each open position's buy and, for a finished trade, its buy and the sell that closed it. `price` is what the tokens cost each, in dollars, when it is
 * known (a demo account keeps it); a live wallet's positions are counted in its own coin, so they have none and sit on the candle's close.
 */
export function tokenFills(
  open: { openedAt: number; cost: number; tokens: number; unit: Unit; price?: number | null }[],
  closed: { openedAt: number; closedAt: number; invested: number; received: number; result: number; unit: Unit }[],
  say: Say,
  money: Money,
  count: (n: number) => string,
): { open: Opened[]; closed: Closed[] } {
  return {
    open: open.map((p) => ({ side: "long" as const, openedAt: p.openedAt, entryPx: p.price ?? null, info: [{ label: say("fillCost"), value: money(p.cost, p.unit) }, { label: say("fillTokens"), value: count(p.tokens) }] })),
    closed: closed.map((c) => ({
      side: "long" as const,
      openedAt: c.openedAt,
      closedAt: c.closedAt,
      info: [{ label: say("fillPutIn"), value: money(c.invested, c.unit) }],
      closeInfo: [
        { label: say("fillTookOut"), value: money(c.received, c.unit) },
        { label: say("fillResult"), value: signed(c.result, money(c.result, c.unit)) },
      ],
    })),
  };
}
