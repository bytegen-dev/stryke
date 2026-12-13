import { SITE_HOST } from "@/lib/links";
import type { PnlCardData } from "@/lib/pnlCard.ts";

/** A prediction position as a P&L card: the gain on what was staked, with the side (YES or NO) as its ticker and the question under it. */
export function predictCard(h: { side: "yes" | "no"; cost: number; worth: number; marketId: string; upDown?: boolean }, question: string, hide: boolean): PnlCardData | null {
  if (!(h.cost > 0)) return null;
  const short = question.length > 34 ? `${question.slice(0, 33).trimEnd()}…` : question;
  return {
    symbol: h.upDown ? (h.side === "yes" ? "UP" : "DOWN") : h.side === "yes" ? "YES" : "NO",
    name: short,
    mint: h.marketId,
    logo: null,
    kind: "position",
    paper: true,
    pct: ((h.worth - h.cost) / h.cost) * 100,
    put: hide ? null : h.cost,
    worth: hide ? null : h.worth,
    unit: "USD",
    openedAt: null,
    closedAt: null,
    labels: { put: "Staked", worth: "Worth now" },
    link: `${SITE_HOST}/predict`,
    doodle: "polymarket",
  };
}
