import { cleanText } from "./project.ts";

/**
 * What RugCheck's free public report says about a token's insiders: groups of wallets that act together (funded from one place, passing the token between them, trading back and forth),
 * and which of the biggest holders are flagged. A signal to weigh, not a verdict, and the data is theirs: it is passed on with its source named. Pure: the fetching is in lib/agent/names.ts.
 */
export interface Insiders {
  /** How many groups of linked wallets were found. */
  networks: number;
  /** Wallets across those groups. */
  wallets: number;
  /** Wallets in the biggest group. */
  largestNetwork: number;
  /** What the groups hold now, as a percent of the supply. Null when the supply is not known. */
  heldPercent: number | null;
  /** How many of the biggest holders RugCheck flags as insiders, and the percent of the supply they hold together. */
  flaggedTopHolders: number;
  flaggedTopHoldersPercent: number;
  /** RugCheck's own named risks, with their level, cut short. */
  risks: { name: string; level: string }[];
}

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

const bigOf = (v: unknown): bigint => {
  try {
    return typeof v === "number" || typeof v === "string" ? BigInt(Math.trunc(Number(v))) : 0n;
  } catch {
    return 0n;
  }
};

/** The insider facts from a RugCheck report (the JSON as it came), or null when it is not one. `supply` is the raw supply of the mint, to turn what the groups hold into a percent. */
export function parseRugcheck(raw: unknown, supply: bigint | null): Insiders | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { insiderNetworks?: unknown; topHolders?: unknown; risks?: unknown; mint?: unknown };
  if (typeof r.mint !== "string") return null;
  const groups = Array.isArray(r.insiderNetworks) ? (r.insiderNetworks as Record<string, unknown>[]).filter((g) => g && typeof g === "object") : [];
  const holders = Array.isArray(r.topHolders) ? (r.topHolders as Record<string, unknown>[]).filter((h) => h && typeof h === "object") : [];
  const flagged = holders.filter((h) => h.insider === true);
  let held = 0n;
  for (const g of groups) held += bigOf(g.currentHolding);
  const heldPercent = supply && supply > 0n ? Math.min(100, Number((held * 10_000n) / supply) / 100) : null;
  const risks = (Array.isArray(r.risks) ? (r.risks as Record<string, unknown>[]) : [])
    .map((k) => ({ name: cleanText(k?.name, 60), level: cleanText(k?.level, 12) }))
    .filter((k): k is { name: string; level: string } => k.name !== null && k.level !== null)
    .slice(0, 8);
  return {
    networks: groups.length,
    wallets: groups.reduce((n, g) => n + num(g.size), 0),
    largestNetwork: groups.reduce((m, g) => Math.max(m, num(g.size)), 0),
    heldPercent,
    flaggedTopHolders: flagged.length,
    flaggedTopHoldersPercent: Math.min(100, Math.round(flagged.reduce((s, h) => s + num(h.pct), 0) * 100) / 100),
    risks,
  };
}
