import { getGecko } from "../journal/coingecko.ts";
import { settleDue } from "../journal/settle.ts";
import { getStores } from "./stores.ts";

/** Scores the journal entries that are due, within `budgetMs`. Part of every scheduler run; does nothing without a CoinGecko key (entries wait for one). */
export async function settleJournal(budgetMs: number): Promise<number> {
  const gecko = getGecko();
  if (!gecko.configured) return 0;
  return settleDue(getStores().journal, gecko, budgetMs);
}
