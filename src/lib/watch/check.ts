import { chainOf } from "../chain/chains.ts";
import { inNative } from "../chain/native.ts";
import type { Dropped, ReadHistory, Receive, Trade } from "../chain/types.ts";
import { dayKey, evaluatePortfolio, type Alert, type Memory } from "../cotrader/rules.ts";
import { priceAt } from "../prices/candles.ts";
import type { PriceSeries } from "../prices/prices.ts";
import { shortMint } from "../format.ts";
import { REFRESH_SECONDS, trackedSet, watchHolders, type HolderState, type TopAccount } from "./holderWatch.ts";
import { openPositions } from "./positions.ts";
import type { PositionView, Watch, WatchState } from "./types.ts";

/** The most tokens whose top holders are watched for one wallet (the biggest by value). */
const MAX_HOLDER_TOKENS = 5;

/** What the stablecoins are called in a deposit alert. */
const STABLE_NAMES: Record<string, string> = { EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: "USDC", Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: "USDT" };

/**
 * One check of a watched wallet: read what is new on the chain, work out what the wallet holds, value it, run the person's rules, and say which alerts are new.
 *
 * What it reads is only what is newer than the last check (the history is asked to stop at the newest transaction already seen), and the trades are kept, so the
 * holdings and their costs are always worked out from the whole record. The first check has no earlier record, so it reads as far back as it is allowed to and is
 * SILENT: it learns what the wallet already holds and what the rules have already said about it, without sending an alert for every old position. From the second
 * check on, a new trade shows up as a new position ("Watching ..."), and the rules speak when they are met.
 *
 * Everything outside (the chain, the prices, the clock) is passed in, so this runs the same on live APIs and on the frozen data of the tests, and on every chain: the
 * amounts are in the watch's chain's own coin, and the prices are of that chain's tokens.
 */

export interface CheckDeps {
  /** The wallet's trades and transfers in, and the newest transaction seen. With `untilSignature`, only what is newer than it. */
  history: (wallet: string, o: { untilSignature?: string }) => Promise<ReadHistory>;
  /** A coin's candles on this watch's chain, from `from` to `now`, or null when there are none. */
  prices: (mint: string, from: number, now: number) => Promise<PriceSeries | null>;
  /** The wallet's balance of the chain's own coin, or null when it could not be read. Optional: without it the balance is simply not updated. */
  balance?: (wallet: string) => Promise<number | null>;
  /** The wallet's stablecoins in dollars, or null when it could not be read. Optional like `balance`. */
  stable?: (wallet: string) => Promise<number | null>;
  /** Current dollar prices of many tokens at once on this chain (the chain's own coin included), for the ones it knows, with each token's ticker. Quick, so it is used first; `prices` is only asked about a token it does not know. */
  quotes?: (mints: string[]) => Promise<Map<string, { price: number; symbol: string }>>;
  /** A token's biggest ordinary wallets and its supply, and what token accounts hold now. Optional: without it top holders are not watched. */
  holders?: {
    top: (mint: string) => Promise<{ supply: bigint; top: TopAccount[] } | null>;
    balances: (accounts: string[]) => Promise<Record<string, bigint> | null>;
  };
  /** Seconds since 1970. */
  now: () => number;
}

export interface CheckOptions {
  /** The person's time zone, as minutes ahead of UTC, for "today". Default 0. */
  utcOffsetMinutes?: number;
  /** A coin that was received free is not watched when it is worth less than this many of the chain's coins: it is a worthless airdrop. Default 0.02. */
  minPosition?: number;
  /** A coin that was bought is not watched when it cost and is worth less than this: it is dust. Much lower than the above, so a small real buy is never missed. Default 0.002. */
  minBought?: number;
  /** The most positions priced in one check, largest cost first. Default 15. */
  maxPriced?: number;
  /** The most trades kept for a wallet. Default 3000. */
  maxTrades?: number;
  /** How long, in milliseconds, a check may spend pricing positions. Past it, the rest keep the value they had at the last check. Default 30000. */
  budgetMs?: number;
}

export interface CheckOutcome {
  state: WatchState;
  memory: Memory;
  view: PositionView[];
  resultToday: number;
  /** The alerts to store, each with a key that stays unique for this holding of the coin (see `unique`). */
  alerts: Alert[];
  /** True when this was the first check: nothing was announced. */
  baseline: boolean;
  /** How many new transactions were read. */
  read: number;
}

const merge = <T extends { signature: string }>(older: T[], newer: T[]): T[] => {
  const by = new Map<string, T>();
  for (const x of older) by.set(x.signature, x);
  for (const x of newer) by.set(x.signature, x);
  return [...by.values()];
};

/** The last close in a series, if it is recent enough to call a current price (within a day), as dollars per token. */
function latest(series: PriceSeries | null, now: number): number | null {
  const last = series?.candles.length ? [...series.candles].sort((a, b) => a.t - b.t)[series.candles.length - 1] : null;
  return last && last.c > 0 && last.t >= now - 86400 ? last.c : null;
}

export async function checkWallet(watch: Watch, deps: CheckDeps, opts: CheckOptions = {}): Promise<CheckOutcome> {
  const now = deps.now();
  const chain = chainOf(watch.chain);
  const nativeMint = chain.native.price.address;
  const minPosition = opts.minPosition ?? 0.02;
  const minBought = opts.minBought ?? 0.002;
  const maxPriced = opts.maxPriced ?? 15;
  const maxTrades = opts.maxTrades ?? 3000;
  const pricingUntil = Date.now() + (opts.budgetMs ?? 30_000);
  const offset = opts.utcOffsetMinutes ?? 0;
  const baseline = watch.state === null;

  // 1. What is new on the chain.
  const history = await deps.history(watch.wallet, { untilSignature: watch.state?.newestSig ?? undefined });
  const parsed = history;

  // 2. The chain's own coin's price: for trades that were paid in a stablecoin, and for turning a coin's dollar price into the chain's money. One lookup serves both.
  const needsNativeHistory = parsed.trades.some((t) => t.usd !== undefined);
  const fresh = parsed.trades;
  const soldFrom = needsNativeHistory ? Math.min(...fresh.filter((t) => t.usd !== undefined).map((t) => t.time)) : now;
  // The native price history is only needed to turn stablecoin trades into the chain's money; for the price now, the quick quote is enough.
  const nativeQuoteRaw = deps.quotes ? (await deps.quotes([nativeMint]).catch(() => new Map<string, { price: number; symbol: string }>())).get(nativeMint) ?? null : null;
  const nativeQuote = nativeQuoteRaw?.price ?? null;
  const nativeSeries = needsNativeHistory || nativeQuote === null ? await deps.prices(nativeMint, Math.min(soldFrom, now - 6 * 3600), now) : null;
  const nativeNowRaw = nativeQuote ?? latest(nativeSeries, now);
  // The native coin's price must be a positive, finite number or we cannot turn token dollar prices into the chain's money.
  const nativeNow = nativeNowRaw !== null && nativeNowRaw > 0 && Number.isFinite(nativeNowRaw) ? nativeNowRaw : null;
  const dropped: Dropped = { ...parsed.dropped };
  const newTrades: Trade[] = needsNativeHistory ? await inNative(fresh, async (t) => (nativeSeries ? priceAt(nativeSeries.candles, t) : null), dropped) : fresh;

  // 3. What the wallet holds, from the whole record.
  const trades = merge(watch.state?.trades ?? [], newTrades).sort((a, b) => b.time - a.time).slice(0, maxTrades);
  const receives: Receive[] = merge(watch.state?.receives ?? [], parsed.receives).sort((a, b) => b.time - a.time).slice(0, maxTrades);
  const { positions, realized } = openPositions(trades, receives);

  // 4. Their value now, in the chain's money. One quick quote for every position first; a token it does not know is priced from its candles, the largest costs first, as
  //    many as the budget allows. If the quotes could not be had at all, every position is priced from its candles. If they could, a token they do not know has no live
  //    pool and so no price: its candles would be no better and take seconds each, so they are not asked for.
  let quoted = new Map<string, { price: number; symbol: string }>();
  let quotesOk = false;
  if (deps.quotes && nativeNow !== null) {
    try {
      quoted = await deps.quotes(positions.map((p) => p.mint));
      quotesOk = true;
    } catch {
      /* fall back below */
    }
  }
  const view: PositionView[] = [];
  const values = new Map<string, number>();
  const symbols = new Map<string, string>();
  let priced = 0;
  for (const p of positions) {
    let value: number | null = null;
    const quote = quoted.get(p.mint);
    if (nativeNow !== null && quote !== undefined) {
      value = (p.tokens * quote.price) / nativeNow;
      if (quote.symbol) symbols.set(p.mint, quote.symbol);
    } else if (quotesOk) {
      // No live pool: no price.
    } else if (nativeNow !== null && priced < maxPriced && Date.now() < pricingUntil) {
      priced++;
      const usd = latest(await deps.prices(p.mint, now - 6 * 3600, now), now);
      if (usd !== null) value = (p.tokens * usd) / nativeNow;
    } else if (nativeNow !== null && Date.now() >= pricingUntil) {
      // Out of time: this position is not priced again now, so it keeps what it was worth at the last check (scaled to the tokens held), not "No price".
      const before = watch.view.find((v) => v.mint === p.mint);
      if (before && before.value !== null && before.tokens > 0) value = (before.value * p.tokens) / before.tokens;
    }
    // A non-finite value (NaN from 0/0, Infinity from divide-by-zero) is no price at all: drop it so it never reaches the rules or gets stored.
    if (value !== null && !Number.isFinite(value)) value = null;
    // Dust and worthless airdrops are not watched: they would only be noise.
    if (Math.max(p.cost, value ?? 0) < (p.free ? minPosition : minBought)) continue;
    if (value !== null) values.set(p.mint, value);
    view.push({ mint: p.mint, tokens: p.tokens, cost: p.cost, openedAt: p.openedAt, free: p.free, value, gainPct: value !== null && p.cost > 0 ? ((value - p.cost) / p.cost) * 100 : null });
  }

  // 5. Today's result: what sells realized today, plus the gain so far on positions that were opened today.
  const today = dayKey(now, offset);
  let resultToday = 0;
  for (const r of realized) if (dayKey(r.time, offset) === today) resultToday += r.proceeds - r.cost;
  for (const v of view) if (v.value !== null && dayKey(v.openedAt, offset) === today) resultToday += v.value - v.cost;

  // 6. The rules. A position with no price this time is not run (there is nothing to compare), and what was remembered about it is kept, so it is not announced
  //    again when its price comes back.
  const evaluable = view.filter((v) => v.value !== null);
  const result = evaluatePortfolio(
    { positions: evaluable.map((v) => ({ position: { mint: v.mint, symbol: symbols.get(v.mint), cost: v.cost, openedAt: v.openedAt }, value: v.value! })), resultToday },
    watch.rules,
    watch.memory,
    now,
    { unit: watch.unit, utcOffsetMinutes: offset },
  );
  const memory: Memory = { positions: { ...result.memory.positions }, day: result.memory.day };
  for (const v of view) if (v.value === null && watch.memory.positions[v.mint]) memory.positions[v.mint] = watch.memory.positions[v.mint];

  // 7. A key for each alert that stays unique for this holding of the coin: selling a coin and buying it again later starts a new holding whose stop alert is a new alert.
  const openedAt = new Map(view.map((v) => [v.mint, v.openedAt]));
  const alerts: Alert[] = baseline ? [] : result.alerts.map((a) => (a.mint && openedAt.has(a.mint) ? { ...a, key: `${a.key}@${openedAt.get(a.mint)}` } : a));

  // 8. Deposits: SOL or a stablecoin that arrived since the last read. The first read only learns what is there, so it says nothing about the past. The key is the transaction, so the
  //    same deposit is never announced twice.
  if (!baseline && watch.rules.depositAlerts !== false) {
    for (const d of parsed.deposits ?? []) {
      const what = d.mint === "native" ? `${d.amount >= 1 ? d.amount.toFixed(2) : d.amount.toFixed(3)} ${chain.native.symbol}` : `$${d.amount.toFixed(2)} ${STABLE_NAMES[d.mint] ?? "in stablecoins"}`;
      alerts.push({ key: `deposit:${d.signature}`, kind: "deposit", severity: "info", title: "Deposit received", body: `${what} arrived in this wallet.`, at: d.time });
    }
  }

  // 9. Top holders: for the biggest few tokens held, whether one of the token's biggest wallets has let go of most of what it had. The first read only takes the snapshot. A read that fails
  //    keeps what was known, so nothing is announced twice or lost.
  const holders: Record<string, HolderState> = {};
  if (deps.holders && watch.rules.holderAlerts !== false) {
    const watched = view.filter((v) => v.value !== null).sort((a, b) => b.value! - a.value!).slice(0, MAX_HOLDER_TOKENS);
    for (const v of watched) {
      const before = watch.memory.holders?.[v.mint];
      try {
        if (Date.now() >= pricingUntil) throw new Error("out of time");
        let state = before;
        if (!state || now - state.at > REFRESH_SECONDS) {
          const top = await deps.holders.top(v.mint);
          if (top) state = trackedSet(top.top, top.supply, now, state);
        }
        if (!state) continue;
        const accounts = Object.keys(state.tracked);
        const balances = accounts.length > 0 ? await deps.holders.balances(accounts) : {};
        if (!balances) throw new Error("balances unavailable");
        const out = watchHolders(state, balances);
        holders[v.mint] = out.state;
        if (!baseline) {
          const name = symbols.get(v.mint) ?? shortMint(v.mint);
          for (const d of out.drops) {
            alerts.push({
              key: `holder:${v.mint}:${d.account}:${d.before}`,
              kind: "holder-sell",
              mint: v.mint,
              severity: "warn",
              title: "A top holder sold",
              body: `A top holder of ${name} (${shortMint(d.owner)}) let go of ${Math.round(d.dropPercent)}% of its tokens, from ${d.sharePercentBefore.toFixed(1)}% to ${d.sharePercentNow.toFixed(1)}% of the supply. It may be a sale or a transfer.`,
              at: now,
            });
          }
        }
      } catch {
        if (before) holders[v.mint] = before;
      }
    }
  }
  memory.holders = holders;

  const newestSig = history.newestSig ?? watch.state?.newestSig ?? null;
  // A balance that cannot be read this time keeps the last one known, rather than showing nothing.
  const nativeBalance = (deps.balance ? await deps.balance(watch.wallet).catch(() => null) : null) ?? watch.state?.nativeBalance ?? null;
  const stableBalance = (deps.stable ? await deps.stable(watch.wallet).catch(() => null) : null) ?? watch.state?.stableBalance ?? null;
  return { state: { trades, receives, newestSig, checkedAt: now, nativeBalance, stableBalance }, memory, view, resultToday, alerts, baseline, read: history.count };
}
