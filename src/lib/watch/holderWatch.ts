/**
 * Top-holder watch: for a token the person holds, which of its biggest wallets are tracked, and when one of them has sold off most of what it had.
 *
 * A wallet is tracked while it is one of the ten biggest ordinary wallets (not a pool or a program) and holds at least `MIN_SHARE_PERCENT` of the supply. For each, the most it has held since
 * it was first seen is kept. When what it holds falls to `DROP_PERCENT` below that, that is an alert, and its new balance becomes the mark, so a wallet selling in small pieces still trips
 * it once the pieces add up. A balance can fall because of a sale or a transfer out: the alert says so. Pure: the reading of balances is in lib/server/holderWatch.ts.
 */

/** A tracked wallet is alerted when it holds this much less than its best (percent). */
export const DROP_PERCENT = 25;
/** Only wallets holding at least this share of the supply (percent) are tracked. */
export const MIN_SHARE_PERCENT = 0.5;
/** How many of the biggest wallets are tracked for a token. */
export const MAX_TRACKED = 10;
/** The tracked set is read again after this long (seconds). */
export const REFRESH_SECONDS = 24 * 3600;

/** One of the biggest accounts of a token, as the chain gives it. */
export interface TopAccount {
  /** The token account's address. */
  account: string;
  /** The wallet that owns it. */
  owner: string;
  /** Raw tokens held. */
  amount: bigint;
}

/** What is kept for one token between checks. Amounts are decimal text (raw tokens), so they survive being stored as JSON. */
export interface HolderState {
  /** The token's total supply, raw. */
  supply: string;
  /** When the tracked set was last read, seconds since 1970. */
  at: number;
  /** By token account: its owner and the most it has held since it was first seen. */
  tracked: Record<string, { owner: string; best: string }>;
}

export interface HolderDrop {
  account: string;
  owner: string;
  before: bigint;
  after: bigint;
  /** Percent of the supply it held at its best, and now. */
  sharePercentBefore: number;
  sharePercentNow: number;
  /** How much of its best it let go, in percent. */
  dropPercent: number;
}

const share = (amount: bigint, supply: bigint): number => (supply > 0n ? Number((amount * 100_000n) / supply) / 1000 : 0);

/** The wallets to track from a token's biggest accounts: the biggest ordinary wallets with a real share. Those already tracked keep their best. */
export function trackedSet(top: TopAccount[], supply: bigint, now: number, previous?: HolderState): HolderState {
  const tracked: HolderState["tracked"] = {};
  if (supply > 0n) {
    const wallets = [...top].filter((t) => t.amount > 0n && share(t.amount, supply) >= MIN_SHARE_PERCENT).sort((a, b) => (a.amount === b.amount ? 0 : a.amount > b.amount ? -1 : 1));
    for (const t of wallets.slice(0, MAX_TRACKED)) {
      const known = previous?.tracked[t.account];
      const best = known && BigInt(known.best) > t.amount ? BigInt(known.best) : t.amount;
      tracked[t.account] = { owner: t.owner, best: best.toString() };
    }
  }
  return { supply: supply.toString(), at: now, tracked };
}

/**
 * Compares what each tracked wallet holds now with its best. `balances` has the raw balance of every tracked account (a closed account is 0). A wallet that holds more than its best has a
 * new best; one that fell by `DROP_PERCENT` or more is a drop, and its best becomes what it holds now. A tracked account with no balance given is left as it was.
 */
export function watchHolders(state: HolderState, balances: Record<string, bigint>): { drops: HolderDrop[]; state: HolderState } {
  const supply = BigInt(state.supply);
  const tracked: HolderState["tracked"] = {};
  const drops: HolderDrop[] = [];
  for (const [account, t] of Object.entries(state.tracked)) {
    const best = BigInt(t.best);
    const now = balances[account];
    if (now === undefined) {
      tracked[account] = t;
    } else if (now >= best) {
      tracked[account] = { owner: t.owner, best: now.toString() };
    } else if (now * 100n <= best * BigInt(100 - DROP_PERCENT)) {
      drops.push({ account, owner: t.owner, before: best, after: now, sharePercentBefore: share(best, supply), sharePercentNow: share(now, supply), dropPercent: Number(((best - now) * 1000n) / best) / 10 });
      tracked[account] = { owner: t.owner, best: now.toString() };
    } else {
      tracked[account] = t;
    }
  }
  return { drops, state: { ...state, tracked } };
}
