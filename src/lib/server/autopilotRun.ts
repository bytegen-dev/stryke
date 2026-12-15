import { equityOf, kill, step, type JournalNote } from "../autopilot/engine.ts";
import { killLive, stepLive, type LiveIo } from "../autopilot/live.ts";
import type { AutopilotState } from "../autopilot/types.ts";
import { exchangeWith, readLive, runLiveAction, tradingKeyFor } from "./livePerps.ts";
import { newEvents } from "../autopilot/report.ts";
import { reportToChat } from "./autopilotReport.ts";
import { isLiveMarket } from "../perps/jupiterLive.ts";
import { venueIo } from "./autopilotVenues.ts";
import { lessonsOf } from "../journal/lessons.ts";
import { recall } from "../journal/recall.ts";
import type { NewJournalEntry } from "../journal/types.ts";
import { byName, getMarkets, type PerpMarket } from "../perps/markets.ts";
import { getStores } from "./stores.ts";

/** A run that was settled less than this long ago (seconds) is left alone, so two schedulers calling at once do not both act. */
const MIN_GAP = 20;

/** The Hyperliquid markets by name, or null when they cannot be read (a run is then left as it is: it never acts on prices it could not read). */
export async function readMarkets(): Promise<Map<string, PerpMarket> | null> {
  try {
    return byName(await getMarkets());
  } catch {
    return null;
  }
}

/** The journal entry for something Autopilot did: a directional trade it opened or closed, marked as placed, so the CoTrader's journal learns from it too. */
function entryFor(accountId: string, n: JournalNote, state: AutopilotState, informed: boolean): NewJournalEntry {
  const up = (n.side === "long") === (n.kind === "open");
  return {
    accountId,
    agentId: "autopilot",
    kind: "perp",
    subject: n.market,
    chain: null,
    symbol: n.symbol,
    direction: up ? 1 : -1,
    action: n.kind,
    summary: `${n.kind === "open" ? "Open" : "Close"} ${n.side} ${n.symbol} at ${n.leverage}x`,
    sizeUsd: n.margin * n.leverage,
    leverage: n.leverage,
    reason: n.kind === "open" ? `Autopilot (${state.config.mode}) opened this when funding showed a crowded side.` : `Autopilot (${state.config.mode}) closed this.`,
    key: `ap:${n.positionId}:${n.kind}`,
    informed,
    looked: ["get_perp_market", "recall_journal"],
    createdAt: n.at * 1000,
  };
}

/** Longer than any step takes, so a server that dies holding a run lets it go. */
const LEASE_MS = 120_000;

/**
 * Works on an account's run with no one else on it, waiting up to `waitMs` for whoever is. Null when it stayed taken. What `work` does must start from the stored run, read
 * inside: one loaded earlier may be older than a Stop.
 */
export async function withRun<T>(accountId: string, waitMs: number, work: () => Promise<T>): Promise<T | null> {
  const store = getStores().autopilot;
  const until = Date.now() + waitMs;
  while (!(await store.lock(accountId, Date.now(), LEASE_MS))) {
    if (Date.now() >= until) return null;
    await new Promise((r) => setTimeout(r, 500));
  }
  try {
    return await work();
  } finally {
    await store.unlock(accountId);
  }
}

/** The wallet's live account through its trading key, or null when trading is not turned on for it. */
export async function liveIo(accountId: string, state: AutopilotState, markets: Map<string, PerpMarket>): Promise<LiveIo | null> {
  const { wallet, venue } = state.live!;
  if (venue === "jupiter" || venue === "strike") return venueIo(accountId, venue, state.agentId, (s) => getStores().autopilot.save(accountId, s));
  const key = await tradingKeyFor(accountId, wallet);
  if (!key) return null;
  const send = exchangeWith(key.privateKey);
  return {
    read: () => readLive(wallet),
    act: (action, state) => runLiveAction(action, state, markets, send, wallet),
    save: (state) => getStores().autopilot.save(accountId, state),
  };
}

/** Runs one account's Autopilot one step: reads the journal's rules, steps the run, keeps it, and writes what it did in the journal. Returns false when it was left alone. */
export async function runOne(accountId: string, _seen: AutopilotState, markets: Map<string, PerpMarket>, now = Math.floor(Date.now() / 1000)): Promise<boolean> {
  return (await withRun(accountId, 0, async () => {
    const state = await getStores().autopilot.get(accountId);
    return state && (state.status === "running" || state.status === "paused") ? stepStored(accountId, state, markets, now) : false;
  })) ?? false;
}

async function stepStored(accountId: string, state: AutopilotState, markets: Map<string, PerpMarket>, now = Math.floor(Date.now() / 1000)): Promise<boolean> {
  if (now - state.lastRunAt < MIN_GAP) return false;
  const stores = getStores();
  const history = await stores.journal.list(accountId, { limit: 500 }).catch(() => []);
  const before = [...state.events];
  if (state.live) {
    const io = await liveIo(accountId, state, markets);
    if (!io) return false;
    await stepLive(state, markets, now, io, { rules: lessonsOf(history).filter((l) => l.type === "rule") });
    await reportToChat(accountId, state, newEvents(before, state.events));
    return true;
  }
  // A practice run on Jupiter trades only what Jupiter does.
  const offered = state.practiceVenue === "jupiter" ? new Map([...markets].filter(([name]) => isLiveMarket(name))) : markets;
  const result = step(state, offered, now, { rules: lessonsOf(history).filter((l) => l.type === "rule") });
  await stores.autopilot.save(accountId, result.state);
  await reportToChat(accountId, result.state, newEvents(before, result.state.events));
  if (result.notes.length) {
    const entries = result.notes.map((n) => entryFor(accountId, n, result.state, recall(history, { market: n.symbol, kind: "perp" }, n.at * 1000).scored > 0));
    await stores.journal.add(entries).catch((e) => console.error("autopilot journal not saved:", e instanceof Error ? e.message : e));
    for (const e of entries) await stores.journal.answer(accountId, "autopilot", e.key, "taken").catch(() => false);
  }
  return true;
}

/** Steps every live run, for at most `budgetMs`. Part of every scheduler run. Returns how many it stepped. */
export async function runAutopilots(budgetMs: number): Promise<number> {
  const live = await getStores().autopilot.live(50);
  if (live.length === 0) return 0;
  const markets = await readMarkets();
  if (!markets) return 0;
  const started = Date.now();
  let n = 0;
  for (const { accountId, state } of live) {
    if (Date.now() - started > budgetMs) break;
    try {
      if (await runOne(accountId, state, markets)) n++;
    } catch (e) {
      console.error("autopilot run failed:", e instanceof Error ? e.message : "unknown error");
    }
  }
  return n;
}

/** The kill switch for an account: closes everything at the markets' prices now. Null when there is no live run, or the markets cannot be read. */
export async function killRun(accountId: string): Promise<AutopilotState | null> {
  return withRun(accountId, 40_000, async () => {
    const stores = getStores();
    const state = await stores.autopilot.get(accountId);
    if (!state || (state.status !== "running" && state.status !== "paused")) return null;
    const markets = await readMarkets();
    if (!markets) return null;
    const now = Math.floor(Date.now() / 1000);
    if (state.live) {
      const io = await liveIo(accountId, state, markets);
      return io ? (await killLive(state, io, now)).state : null;
    }
    const next = kill(state, markets, now);
    await stores.autopilot.save(accountId, next);
    return next;
  });
}

/** What a run is worth now, at the markets' prices. */
export const worthOf = equityOf;
