import type { DemoHistory } from "./history.ts";

/** One line of the export: a spot trade or a closed perp position, with the transaction that holds it on the chain. */
export interface ExportRow {
  kind: "spot" | "perp";
  time: string;
  /** For a spot trade, the token's address; for a perp, the market, with its provider before a colon when it is not Hyperliquid ("jup:SOL"). */
  market: string;
  side: string;
  size: string;
  entryPrice: string;
  exitPrice: string;
  usd: string;
  resultUsd: string;
  feesUsd: string;
  leverage: string;
  reason: string;
  signature: string;
  explorer: string;
}

const dollars = (n: bigint) => (Number(n) / 1e6).toFixed(2);
const price = (n: bigint) => (Number(n) / 1e12).toString();
const iso = (t: number | null) => (t ? new Date(t * 1000).toISOString() : "");
const link = (sig: string) => `https://solscan.io/tx/${sig}?cluster=devnet`;

/** Every spot trade and closed perp position in the account's history, oldest first, as rows. Each carries the transaction signature that proves it on the chain. */
export function exportRows(h: DemoHistory): ExportRow[] {
  const spot = h.trades.map((t) => ({
    order: t.order,
    row: { kind: "spot" as const, time: iso(t.time), market: t.mint, side: t.side, size: (Number(t.amount) / 10 ** t.decimals).toString(), entryPrice: price(t.price), exitPrice: "", usd: dollars(t.usd), resultUsd: t.side === "sell" ? dollars(t.pnl) : "", feesUsd: "", leverage: "", reason: "", signature: t.signature, explorer: link(t.signature) },
  }));
  const perps = h.closes.map((c) => ({
    order: c.order,
    row: { kind: "perp" as const, time: iso(c.time), market: c.market, side: c.side, size: (Number(c.size) / 1e8).toString(), entryPrice: price(c.entryPx), exitPrice: price(c.exitPx), usd: dollars(c.marginIn), resultUsd: dollars(c.pnl), feesUsd: dollars(c.fees), leverage: String(c.leverage), reason: c.reason, signature: c.signature, explorer: link(c.signature) },
  }));
  return [...spot, ...perps].sort((a, b) => a.order - b.order).map((x) => x.row);
}

const quoted = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** The rows as a CSV a spreadsheet opens. */
export function toCsv(rows: ExportRow[]): string {
  const cols = Object.keys(rows[0] ?? { kind: "", time: "", market: "", side: "", size: "", entryPrice: "", exitPrice: "", usd: "", resultUsd: "", feesUsd: "", leverage: "", reason: "", signature: "", explorer: "" }) as (keyof ExportRow)[];
  return [cols.join(","), ...rows.map((r) => cols.map((c) => quoted(r[c])).join(","))].join("\n") + "\n";
}
