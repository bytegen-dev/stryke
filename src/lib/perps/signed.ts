import type { OpenOrder, Trim } from "./paper.ts";

/** What a person can ask of a perps account: the demo one (on the program) or their live one on Hyperliquid. A position is named by its market. */
export type PerpAction =
  | ({ action: "open" } & OpenOrder)
  | { action: "close"; id: string; fraction: number }
  | { action: "exits"; id: string; stopPx?: number | null; trims?: Trim[] | null }
  | { action: "reset" };

/** Reads what the page sent as an action, or null when it is not one. Numbers are checked again by the engine. */
export function parseAction(body: unknown): PerpAction | null {
  const b = body as Record<string, unknown> | null;
  if (!b || typeof b !== "object") return null;
  const id = typeof b.id === "string" && b.id.length <= 40 ? b.id : null;
  const trims = Array.isArray(b.trims) ? (b.trims as Trim[]) : b.trims === null ? null : undefined;
  const stopPx = typeof b.stopPx === "number" ? b.stopPx : b.stopPx === null ? null : undefined;
  switch (b.action) {
    case "open":
      if (typeof b.market !== "string" || (b.side !== "long" && b.side !== "short") || typeof b.margin !== "number" || typeof b.leverage !== "number") return null;
      return { action: "open", market: b.market, side: b.side, margin: b.margin, leverage: b.leverage, stopPx, trims };
    case "close":
      return id && typeof b.fraction === "number" ? { action: "close", id, fraction: b.fraction } : null;
    case "exits":
      return id ? { action: "exits", id, stopPx, trims } : null;
    case "reset":
      return { action: "reset" };
    default:
      return null;
  }
}

/** An EVM address, as text. */
export const isEvmAddress = (a: unknown): a is string => typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a);
