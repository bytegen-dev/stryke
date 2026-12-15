"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PerpMarket } from "@/lib/perps/markets.ts";
import { viewAccount, type AccountView } from "@/lib/perps/paper.ts";
import type { PerpAction } from "@/lib/perps/signed.ts";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { readPaperAccount, waitForChange, paperAccountAddress } from "@/lib/paper/account";
import { dueMarkets } from "@/lib/paper/due.ts";
import { PAPER_CHANGED_EVENT } from "@/lib/paper/events.ts";
import { closedPerps, fetchPaperHistory, type PerpClose } from "@/lib/paper/history.ts";
import { paperError } from "@/lib/paper/messages.ts";
import { demoPerpsAccount, symbolOf } from "@/lib/paper/perps.ts";
import { unopenedAccount, type PaperAccountView } from "@/lib/paper/positions.ts";
import { STARTING_USD } from "@/lib/paper/program.ts";
import { fetchPerpPrice } from "@/lib/paper/signedPrice.ts";
import { buildClosePerpTx, buildOpenPerpTx, buildResetTx, buildSetExitsTx, PAPER_CHAIN } from "@/lib/paper/tx.ts";

/** How often the account and the markets are read again while the screen is open and in view: positions move with the market. */
const EVERY_MS = 10_000;
/** The server is asked to settle a position that is due (a liquidation, a stop, a take profit) at most this often, and the account is read again this long after, once it has landed. */
const SETTLE_EVERY_MS = 20_000;
const SETTLE_LANDS_MS = 4_000;

/** What changes when anything in the account changes, to tell a new read from the last one. */
const stamp = (v: PaperAccountView | null) => (v ? JSON.stringify(v, (_, x) => (typeof x === "bigint" ? x.toString() : x)) : "none");


/**
 * The perps side of the signed-in wallet's demo account, read from the program on the test network, and Hyperliquid's markets, read when the screen opens and every few
 * seconds while it is in view. `act` sends an order as a transaction the wallet signs, and answers with what went wrong, or null when it went through (the account is then
 * the new one). The perps result counts only perps: what was closed since the last reset, and what is open now.
 */
export function usePaperPerps(provider: "hyperliquid" | "jupiter" | "phoenix" = "hyperliquid", enabled = true) {
  const { paperSigner: signer, replayChecked } = useSigningWallet();
  const owner = enabled ? signer?.address ?? null : null;
  const [chain, setChain] = useState<{ owner: string; view: PaperAccountView | null } | null>(null);
  const [closes, setCloses] = useState<{ owner: string; closes: PerpClose[]; resetAt: number } | null>(null);
  const [venues, setVenues] = useState<Record<"hyperliquid" | "jupiter" | "phoenix", PerpMarket[]> | null>(null);
  const [failed, setFailed] = useState(false);
  /** Counts reads and orders: a read's answer is used only if nothing was read or ordered after it started, so a slow read never puts back the account an order replaced. */
  const seq = useRef(0);
  /** The account the last order left, read right after `act` (the state has not been drawn yet then). */
  const after = useRef<AccountView | null>(null);
  /** The history is read again only when the account has changed. */
  const historyFor = useRef<string | null>(null);

  const readHistory = useCallback(async (trader: string, view: PaperAccountView | null): Promise<{ closes: PerpClose[]; resetAt: number } | null> => {
    const key = `${trader}:${stamp(view)}`;
    if (!view) {
      const none = { owner: trader, closes: [], resetAt: -1 };
      setCloses(none);
      return none;
    }
    if (historyFor.current === key) return null;
    try {
      const h = await fetchPaperHistory(await paperAccountAddress(trader), trader);
      historyFor.current = key;
      const read = { owner: trader, closes: h.closes, resetAt: h.resets.length ? Math.max(...h.resets) : -1 };
      setCloses(read);
      return read;
    } catch {
      return null; // the positions still show; the finished trades come with the next read
    }
  }, []);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    const m = fetch("/api/perps/markets?venue=all", { cache: "no-store" })
      .then((r) => r.json())
      .then((j: { venues?: Record<"hyperliquid" | "jupiter" | "phoenix", PerpMarket[]> }) => j.venues && setVenues(j.venues))
      .catch(() => null);
    if (!owner) {
      await m;
      return;
    }
    try {
      const view = await readPaperAccount(owner);
      if (mine !== seq.current) return;
      setChain({ owner, view });
      setFailed(false);
      void readHistory(owner, view);
    } catch {
      if (mine === seq.current) setFailed(true);
    }
    await m;
  }, [owner, readHistory]);

  useEffect(() => {
    if (!enabled) return;
    let id: ReturnType<typeof setInterval> | null = null;
    const first = setTimeout(() => void load(), 0);
    id = setInterval(() => document.visibilityState === "visible" && void load(), EVERY_MS);
    const onShow = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener(PAPER_CHANGED_EVENT, onShow);
    return () => {
      clearTimeout(first);
      if (id) clearInterval(id);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener(PAPER_CHANGED_EVENT, onShow);
    };
  }, [load, enabled]);

  // One account holds every provider's positions, told apart by the market's name ("jup:SOL", "phx:SOL"), so a position is priced from whichever list it belongs to; the screen lists the chosen provider's markets.
  const markets = venues ? venues[provider] : null;
  const byName = useMemo(() => new Map(venues ? [...venues.hyperliquid, ...venues.jupiter, ...venues.phoenix].map((m) => [m.name, m]) : []), [venues]);
  const view = chain && chain.owner === owner ? chain.view : null;
  const opened = Boolean(view);

  // A position past its liquidation price (or its stop or take profit) is settled by the scheduler on the server, once a minute; with the screen open it is not left to that:
  // the server is asked to settle it as soon as the prices show it is due, and the account is read again once that has landed.
  const poked = useRef(0);
  useEffect(() => {
    if (!owner || !view || view.perps.length === 0 || byName.size === 0) return;
    if (dueMarkets(view, byName, Math.floor(Date.now() / 1000)).length === 0) return;
    if (Date.now() - poked.current < SETTLE_EVERY_MS) return;
    poked.current = Date.now();
    void fetch("/api/paper/settle", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ trader: owner }) })
      .then(() => setTimeout(() => void load(), SETTLE_LANDS_MS))
      .catch(() => {});
  }, [owner, view, byName, load]);

  const build = useCallback(
    (v: PaperAccountView | null, list: PerpClose[], resetAt: number): AccountView | null => {
      if (!owner) return null;
      const since = list.filter((c) => c.order > resetAt);
      const history = closedPerps(since, (m) => symbolOf(m, byName));
      const acc = viewAccount(demoPerpsAccount(v ?? unopenedAccount(owner), history, byName), byName);
      // The perps result is what perps made: the trades closed since the last reset and what is open now.
      const totalPnl = history.reduce((s, c) => s + c.pnl, 0) + acc.positions.reduce((s, p) => s + p.margin - p.marginIn + (p.unrealizedPnl ?? 0), 0);
      return { ...acc, totalPnl, equity: STARTING_USD + totalPnl };
    },
    [owner, byName],
  );

  const ready = Boolean(owner && chain?.owner === owner && closes?.owner === owner);
  const account = useMemo(() => (ready ? build(view, closes?.closes ?? [], closes?.resetAt ?? -1) : null), [ready, build, view, closes]);

  const act = useCallback(
    async (action: PerpAction): Promise<string | null> => {
      if (!signer) return "Your wallet isn't ready. Try again in a moment.";
      const trader = signer.address;
      seq.current++;
      try {
        const current = await readPaperAccount(trader);
        const number = current?.tradeCount ?? 0n;
        let tx: Uint8Array;
        let changed: (v: PaperAccountView | null) => boolean;
        const before = stamp(current);
        if (action.action === "open") {
          const price = await fetchPerpPrice({ market: action.market, action: action.side === "long" ? "open-long" : "open-short", trader, tradeNumber: number });
          tx = await buildOpenPerpTx({ trader, side: action.side, margin: action.margin, leverage: action.leverage, stopPx: action.stopPx, trims: action.trims, price, init: !current });
          changed = (v) => (v?.tradeCount ?? 0n) > number;
        } else if (action.action === "close") {
          const price = await fetchPerpPrice({ market: action.id, action: "close", trader, tradeNumber: number });
          tx = await buildClosePerpTx({ trader, fraction: action.fraction, price });
          changed = (v) => (v?.tradeCount ?? 0n) > number;
        } else if (action.action === "exits") {
          const p = current?.perps.find((x) => x.market === action.id);
          if (!p) return "That position is already closed.";
          tx = await buildSetExitsTx({ trader, market: action.id, stopPx: action.stopPx === undefined ? p.stopPx : action.stopPx, trims: action.trims === undefined ? p.trims : (action.trims ?? []) });
          changed = (v) => stamp(v) !== before;
        } else {
          if (!current) return null;
          tx = await buildResetTx(trader);
          changed = (v) => (v?.resetCount ?? 0) > current.resetCount;
        }
        await signer.signAndSendTransaction(tx, { chain: PAPER_CHAIN });
        const next = await waitForChange(trader, changed);
        seq.current++;
        setChain({ owner: trader, view: next });
        const h = await readHistory(trader, next);
        after.current = build(next, h?.closes ?? [], h?.resetAt ?? -1);
        window.dispatchEvent(new Event(PAPER_CHANGED_EVENT));
        return null;
      } catch (e) {
        return paperError(e);
      }
    },
    [signer, readHistory, build],
  );

  const retry = useCallback(() => {
    setFailed(false);
    void load();
  }, [load]);

  const lastAfterOrder = useCallback(() => after.current, []);

  /** Known to have no Solana wallet to sign with: the Demo screen's Spot tab is where one is connected. */
  const needsWallet = replayChecked && !owner;
  return { account, markets, byName, failed, act, retry, lastAfterOrder, opened, needsWallet };
}
