import { marketIconPicture } from "@/components/perps/MarketIcon";
import { SITE_HOST } from "@/lib/links";
import type { PnlCardData } from "@/lib/pnlCard.ts";

/** A position or a finished trade as a P&L card: the gain on the margin put in, with the side and leverage under the market's name. */
export function perpCard(t: { market: string; symbol: string; side: "long" | "short"; leverage: number; marginIn: number; openedAt: number }, pnl: number | null, closedAt: number | null, hide: boolean): PnlCardData | null {
  if (pnl === null || !(t.marginIn > 0)) return null;
  return {
    symbol: t.symbol,
    name: `${t.side === "long" ? "Long" : "Short"} ${t.leverage}x`,
    mint: t.market,
    logo: marketIconPicture(t.market),
    kind: closedAt === null ? "position" : "closed",
    paper: true,
    pct: (pnl / t.marginIn) * 100,
    put: hide ? null : t.marginIn,
    worth: hide ? null : t.marginIn + pnl,
    unit: "USD",
    openedAt: t.openedAt,
    closedAt,
    roundLogo: true,
    link: `${SITE_HOST}/perps`,
    doodle: "hyperliquid",
  };
}
