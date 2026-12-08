import type { CopyEvent, CopyStore, CopySub } from "../copy/store.ts";
import { decide, QUIET_SKIPS, readDir, type CopyOrder } from "../perps/copy.ts";
import { parseClearinghouse, parseFills, type LiveFill } from "../perps/hyperliquid.ts";
import { getJupiterMarkets } from "../perps/jupiter.ts";
import { byName, getMarkets, type PerpMarket } from "../perps/markets.ts";
import { closePosition, newAccount, openPosition, parseAccount, settle, type PaperPerpsAccount } from "../perps/paper.ts";
import type { Payload } from "../push/notify.ts";
import { exchangeWith, hlInfo, readLive, runLiveAction, tradingKeyFor } from "./livePerps.ts";
import { notifyAccount } from "./notify.ts";
import { getStores } from "./stores.ts";

/** A confirmation not answered in this long (ms) is dropped: the lead's price has moved on and copying it now would be a different trade. */
export const CONFIRM_WINDOW_MS = 2 * 60_000;

type Held = "long" | "short" | null;

/** Everything the worker reaches outside itself for, so it can be run against fakes. */
export interface CopyDeps {
  store: CopyStore;
  markets(): Promise<Map<string, PerpMarket>>;
  /** Jupiter's markets, which the Jupiter demo accounts are priced on. Without it those accounts are left to settle when their owner next opens the page. */
  jupiterMarkets?(): Promise<Map<string, PerpMarket>>;
  /** The lead's fills after this time (ms), oldest first. */
  fills(lead: string, afterMs: number): Promise<LiveFill[]>;
  leadValue(lead: string): Promise<number>;
  notify(accountId: string, payloads: Payload[]): Promise<unknown>;
  /** Carries orders out for one copy; says how each went. */
  execute(sub: CopySub, orders: CopyOrder[], markets: Map<string, PerpMarket>): Promise<{ ok: boolean; note: string }>;
  /** The side this copy holds on a market now. */
  held(sub: CopySub, market: string): Promise<Held>;
  now(): number;
}

/** A trader who adds to a position ten times in a minute is one notification, not ten: the same copy and market is told about again only after this long (ms). */
export const NOTIFY_GAP_MS = 2 * 60_000;
const lastTold = new Map<string, number>();
const toldRecently = (key: string, now: number) => {
  const at = lastTold.get(key);
  if (at !== undefined && now - at < NOTIFY_GAP_MS) return true;
  lastTold.set(key, now);
  if (lastTold.size > 5000) for (const [k, v] of lastTold) if (now - v >= NOTIFY_GAP_MS) lastTold.delete(k);
  return false;
};

/** What a newer order adds to one already waiting for an answer, when the two are the same kind of order on the same market; null when they are different and should stand apart. */
export function mergeOrders(waiting: CopyOrder[], next: CopyOrder[]): CopyOrder[] | null {
  if (waiting.length !== 1 || next.length !== 1) return null;
  const [a] = waiting;
  const [b] = next;
  if (a.market !== b.market) return null;
  if (a.action === "open" && b.action === "open" && a.side === b.side) return [{ ...a, margin: a.margin + b.margin }];
  if (a.action === "close" && b.action === "close") return [{ ...a, fraction: Math.min(1, a.fraction + b.fraction) }];
  return null;
}

const label = (o: CopyOrder, m: Map<string, PerpMarket>) => {
  const sym = m.get(o.market)?.symbol ?? o.market;
  return o.action === "open" ? `open a ${sym} ${o.side}` : `close ${Math.round(o.fraction * 100)}% of ${sym}`;
};

/** One pass: handles every new fill of every followed trader (or only of `only`, when a fill was just reported). Returns how many events it recorded. */
export async function runCopyTick(d: CopyDeps, only?: string[]): Promise<number> {
  const subs = (await d.store.activeSubs()).filter((s) => !only || only.includes(s.lead));
  if (subs.length === 0) return 0;
  const markets = await d.markets();
  const byLead = new Map<string, CopySub[]>();
  for (const s of subs) byLead.set(s.lead, [...(byLead.get(s.lead) ?? []), s]);
  let recorded = 0;
  await Promise.all(
    [...byLead].map(async ([lead, group]) => {
      let fills: LiveFill[];
      try {
        fills = await d.fills(lead, Math.min(...group.map((s) => s.cursorMs)));
      } catch {
        return; // the next pass tries again from the same place
      }
      let value: number | null = null;
      for (const sub of group) {
        const fresh = fills.filter((f) => f.time > sub.cursorMs);
        if (fresh.length === 0) continue;
        if (value === null) value = await d.leadValue(lead).catch(() => 0);
        const seen = new Set<number>();
        for (const f of fresh) {
          const first = !seen.has(f.oid);
          seen.add(f.oid);
          recorded += (await handleFill(d, sub, f, value, markets, first)) ? 1 : 0;
          await d.store.setCursor(sub.id, f.time);
        }
      }
    }),
  );
  return recorded;
}

async function handleFill(d: CopyDeps, sub: CopySub, f: LiveFill, leadValue: number, markets: Map<string, PerpMarket>, first: boolean): Promise<boolean> {
  if (sub.mode === "watch") {
    if (!readDir(f.dir)) return false;
    const ev = await d.store.addEvent({ subId: sub.id, accountId: sub.accountId, key: `${f.oid}:${f.tid}`, market: f.coin, side: f.dir.includes("Short") && !f.dir.startsWith("Close") ? "short" : "long", dir: f.dir, px: f.px, orders: [], status: "watched", note: "" });
    if (!ev) return false;
    if (sub.notify && !toldRecently(`${sub.id}:${f.coin}`, d.now())) {
      const who = sub.leadName || `${sub.lead.slice(0, 6)}…${sub.lead.slice(-4)}`;
      await d.notify(sub.accountId, [{ title: `${who}: ${f.dir} ${markets.get(f.coin)?.symbol ?? f.coin}`, body: `${f.size} at $${f.px}`, url: "/perps", tag: `watch-${ev.id}` }]);
    }
    return true;
  }
  // A practice copy trades the person's own demo account, which only their wallet can read and sign for, so it is checked when they review it.
  const held = sub.mode === "demo" ? (readDir(f.dir)?.closes ?? null) : await d.held(sub, f.coin).catch(() => null);
  const dec = decide(f, leadValue, sub.settings, markets, held, first);
  const base = { subId: sub.id, accountId: sub.accountId, key: `${f.oid}:${f.tid}`, market: f.coin, side: f.dir.includes("Short") && !f.dir.startsWith("Close") ? "short" : "long", dir: f.dir, px: f.px, orders: dec.orders };
  if (dec.orders.length === 0) {
    if (!dec.skipped || QUIET_SKIPS.includes(dec.skipped)) return false;
    return (await d.store.addEvent({ ...base, status: "skipped", note: dec.skipped })) !== null;
  }
  const who = sub.leadName || `${sub.lead.slice(0, 6)}…${sub.lead.slice(-4)}`;
  const what = dec.orders.map((o) => label(o, markets)).join(" and ");
  if (sub.confirm || sub.mode === "demo") {
    const waiting = await d.store.pendingFor(sub.id, f.coin);
    const joined = waiting && d.now() - waiting.createdAt < CONFIRM_WINDOW_MS ? mergeOrders(waiting.orders, dec.orders) : null;
    const merged = joined?.map((o) => (o.action === "open" ? { ...o, margin: Math.min(o.margin, sub.settings.maxEntry) } : o)) ?? null;
    // Another trade of the same kind on a market already waiting for an answer joins it: one question, one notification.
    if (waiting && merged && (await d.store.mergeEvent(waiting.id, merged, f.px))) return false;
    const ev = await d.store.addEvent({ ...base, status: "pending", note: "" });
    if (!ev) return false;
    const added = f.startPosition !== 0 && !f.dir.startsWith("Close");
    const verb = added ? "added to" : "traded";
    if (!toldRecently(`${sub.id}:${f.coin}`, d.now())) await d.notify(sub.accountId, [{ title: `${who} ${verb} ${markets.get(f.coin)?.symbol ?? f.coin}`, body: `Copy it? ${what[0].toUpperCase()}${what.slice(1)}. Confirm within 2 minutes.`, url: `${sub.mode === "demo" ? "/demo?tab=perps&" : "/perps?"}copy=${ev.id}`, tag: `copy-${sub.id}-${f.coin}` }]);
    return true;
  }
  // Recorded first so a second pass cannot copy the same fill twice, then carried out.
  const ev = await d.store.addEvent({ ...base, status: "pending", note: "" });
  if (!ev) return false;
  const r = await d.execute(sub, dec.orders, markets).catch((e) => ({ ok: false, note: e instanceof Error ? e.message : "It failed." }));
  await d.store.resolveEvent(ev.id, r.ok ? "done" : "failed", r.note);
  if (sub.notify && !toldRecently(`${sub.id}:${f.coin}`, d.now())) await d.notify(sub.accountId, [{ title: r.ok ? `Copied ${who}` : `Couldn't copy ${who}`, body: r.ok ? `Your cotrader did: ${what}.` : r.note, url: "/perps", tag: `copy-${ev.id}` }]);
  return true;
}

/** Approves a pending event: carries out its orders now. */
export async function approveEvent(d: CopyDeps, accountId: string, id: string): Promise<{ ok: boolean; note: string }> {
  const ev = await d.store.getEvent(accountId, id);
  if (!ev || ev.status !== "pending") return { ok: false, note: "That one is no longer waiting." };
  if (d.now() - ev.createdAt > CONFIRM_WINDOW_MS) {
    await d.store.resolveEvent(id, "expired", "The price had moved on.");
    return { ok: false, note: "Too late: the price had moved on." };
  }
  const sub = await d.store.getSub(accountId, ev.subId);
  if (!sub) return { ok: false, note: "That copy was stopped." };
  const markets = await d.markets();
  // Closes are re-checked against what is held now; opens are carried out as asked.
  const r = await d.execute(sub, ev.orders, markets).catch((e) => ({ ok: false, note: e instanceof Error ? e.message : "It failed." }));
  await d.store.resolveEvent(id, r.ok ? "done" : "failed", r.note);
  return r;
}

export async function declineEvent(d: CopyDeps, accountId: string, id: string): Promise<boolean> {
  const ev = await d.store.getEvent(accountId, id);
  return ev ? d.store.resolveEvent(id, "declined", "") : false;
}

/** Marks old confirmations expired. */
export async function expireOld(d: CopyDeps): Promise<CopyEvent[]> {
  return d.store.expirePending(d.now() - CONFIRM_WINDOW_MS);
}

/** The practice account kept here for a demo copy. */
export async function loadDemo(store: CopyStore, accountId: string, now: number): Promise<PaperPerpsAccount> {
  const raw = await store.getDemo(accountId);
  let parsed: PaperPerpsAccount | null = null;
  try {
    parsed = raw ? parseAccount(JSON.parse(raw)) : null;
  } catch {
    parsed = null;
  }
  return parsed ?? newAccount(now);
}

/**
 * Settles the stops, take profits, liquidations and funding of every practice account kept here: the demo copies on Hyperliquid's prices, and the Jupiter demo accounts
 * (keys starting `jup:`) on Jupiter's, so a liquidation happens with the page closed too.
 */
export async function settleDemoCopies(d: CopyDeps): Promise<void> {
  let hl: Map<string, PerpMarket> | null = null;
  let jup: Map<string, PerpMarket> | null | undefined;
  for (const { accountId, state } of await d.store.demoAccounts()) {
    try {
      const acc = parseAccount(JSON.parse(state));
      if (!acc || acc.positions.length === 0) continue;
      let markets: Map<string, PerpMarket> | null;
      if (accountId.startsWith("jup:")) {
        if (!d.jupiterMarkets) continue;
        // Read once for the pass; if Jupiter can't be reached these accounts wait for the next one.
        jup ??= await d.jupiterMarkets().catch(() => null);
        markets = jup;
      } else {
        hl ??= await d.markets();
        markets = hl;
      }
      if (!markets) continue;
      const out = settle(acc, markets, Math.floor(d.now() / 1000));
      if (out.events.length > 0) await d.store.putDemo(accountId, JSON.stringify(out.account));
    } catch {
      /* a broken account is left alone */
    }
  }
}

/** The real dependencies. */
export function realDeps(): CopyDeps {
  const store = getStores().copy;
  return {
    store,
    markets: async () => byName(await getMarkets()),
    jupiterMarkets: async () => byName(await getJupiterMarkets()),
    fills: async (lead, afterMs) => parseFills(await hlInfo<unknown>({ type: "userFillsByTime", user: lead, startTime: afterMs + 1 })).sort((a, b) => a.time - b.time || a.tid - b.tid),
    leadValue: async (lead) => parseClearinghouse(await hlInfo({ type: "clearinghouseState", user: lead })).accountValue,
    notify: notifyAccount,
    now: () => Date.now(),
    async held(sub, market) {
      if (sub.mode === "live") return (await readLive(sub.wallet)).summary.positions.find((p) => p.coin === market)?.side ?? null;
      const acc = await loadDemo(store, sub.accountId, Math.floor(Date.now() / 1000));
      return acc.positions.find((p) => p.market === market)?.side ?? null;
    },
    async execute(sub, orders, markets) {
      if (sub.mode === "live") {
        const key = await tradingKeyFor(sub.accountId, sub.wallet);
        if (!key) return { ok: false, note: "Trading isn't turned on for this wallet." };
        const send = exchangeWith(key.privateKey);
        for (const o of orders) {
          const state = await readLive(sub.wallet);
          const r = await runLiveAction(o.action === "open" ? { action: "open", market: o.market, side: o.side, margin: o.margin, leverage: o.leverage } : { action: "close", id: o.market, fraction: o.fraction }, state, markets, send, sub.wallet);
          if (!r.ok) return { ok: false, note: r.error };
        }
        return { ok: true, note: "" };
      }
      let acc = await loadDemo(store, sub.accountId, Math.floor(Date.now() / 1000));
      const now = Math.floor(Date.now() / 1000);
      for (const o of orders) {
        if (o.action === "open") {
          const r = openPosition(acc, { market: o.market, side: o.side, margin: o.margin, leverage: o.leverage }, markets.get(o.market), now);
          if (!r.ok) return { ok: false, note: r.error };
          acc = r.value.account;
        } else {
          const p = acc.positions.find((x) => x.market === o.market);
          if (!p) continue;
          const r = closePosition(acc, p.id, o.fraction, markets.get(o.market), now);
          if (!r.ok) return { ok: false, note: r.error };
          acc = r.value;
        }
      }
      await store.putDemo(sub.accountId, JSON.stringify(acc));
      return { ok: true, note: "" };
    },
  };
}

/** One full pass for the scheduler: new fills, expired confirmations, practice-account settling. */
export async function runCopyPass(only?: string[]): Promise<number> {
  const d = realDeps();
  const n = await runCopyTick(d, only);
  // A pass set off by one trader's fill only copies that trader; the housekeeping waits for the regular pass.
  if (only) return n;
  await expireOld(d);
  await settleDemoCopies(d);
  return n;
}
