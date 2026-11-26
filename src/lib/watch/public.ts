import type { Rules } from "../cotrader/rules.ts";
import type { PositionView, Watch } from "./types.ts";

/** What the page is told about a watch: no stored trades and no engine memory, just what it shows. */
export interface PublicWatch {
  id: string;
  wallet: string;
  /** What the person calls it; empty when unnamed. */
  name: string;
  unit: Watch["unit"];
  rules: Rules;
  view: PositionView[];
  resultToday: number;
  /** When it was last checked (seconds since 1970), or null if never. */
  checkedAt: number | null;
  /** When the wallet last traded or received something (seconds since 1970), or null if nothing has been read. */
  lastActivityAt: number | null;
  /** The wallet's SOL balance at the last check that could read it, or null. */
  solBalance: number | null;
  /** The wallet's USDC, in dollars, or null when it could not be read. */
  usdcBalance: number | null;
}

const lastActivity = (w: Watch): number | null => {
  const times = [...(w.state?.trades ?? []).map((t) => t.time), ...(w.state?.receives ?? []).map((r) => r.time)];
  return times.length ? Math.max(...times) : null;
};

export const toPublic = (w: Watch): PublicWatch => ({ id: w.id, wallet: w.wallet, name: w.name, unit: w.unit, rules: w.rules, view: w.view, resultToday: w.resultToday, checkedAt: w.state?.checkedAt ?? null, lastActivityAt: lastActivity(w), solBalance: w.state?.solBalance ?? null, usdcBalance: w.state?.usdcBalance ?? null });
