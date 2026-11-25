import type { Rules } from "../cotrader/rules.ts";
import type { PositionView, Watch } from "./types.ts";

/** What the page is told about a watch: no stored trades and no engine memory, just what it shows. */
export interface PublicWatch {
  id: string;
  wallet: string;
  unit: Watch["unit"];
  rules: Rules;
  view: PositionView[];
  resultToday: number;
  /** When it was last checked (seconds since 1970), or null if never. */
  checkedAt: number | null;
  /** The wallet's SOL balance at the last check that could read it, or null. */
  solBalance: number | null;
}

export const toPublic = (w: Watch): PublicWatch => ({ id: w.id, wallet: w.wallet, unit: w.unit, rules: w.rules, view: w.view, resultToday: w.resultToday, checkedAt: w.state?.checkedAt ?? null, solBalance: w.state?.solBalance ?? null });
