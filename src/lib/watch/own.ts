import { DEFAULT_CHAIN } from "../chain/chains.ts";
import type { Unit } from "../cotrader/rules.ts";
import { REPLAY_WALLET_NAME } from "./name.ts";
import { DEFAULT_RULES } from "./rules.ts";
import type { WatchStore } from "./store.ts";

/**
 * Watches a new login's own Stryke wallet, named "Stryke wallet", so the Overview has something to show the first time. It is done once, when the login is first linked
 * to its account (never on a later sign-in, so a wallet the person removed stays removed). Returns whether a watch was added; a failure is no reason to fail the sign-in.
 */
export async function watchStrykeWallet(watches: WatchStore, accountId: string, wallet: string): Promise<boolean> {
  try {
    const added = await watches.add(accountId, DEFAULT_CHAIN, wallet, DEFAULT_RULES, "SOL" satisfies Unit, [wallet]);
    if (!added.ok) return false;
    await watches.update(accountId, added.watch.id, { name: REPLAY_WALLET_NAME });
    return true;
  } catch {
    return false;
  }
}
