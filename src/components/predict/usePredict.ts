"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { readPredictAccount, type PredictAccountView } from "@/lib/predict/account.ts";
import type { PredictMarket } from "@/lib/predict/markets.ts";
import { sharePrice } from "@/lib/predict/price.ts";

const EVERY_MS = 15_000;
/** An Up or Down round on screen is read this often: its price moves by the second. */
const ROUND_EVERY_MS = 4_000;

/** One thing held in a market: shares of one side, what they cost, and what they would fetch if sold now. */
export interface Holding {
  marketId: string;
  side: "yes" | "no";
  shares: number;
  cost: number;
  worth: number;
}

/**
 * Everything the Predict screens of the demo need: Polymarket's questions, and the wallet's prediction account on devnet (its balance and what it holds), read every few
 * seconds and after each order. `also` names questions to read even when they are no longer in the list, such as the one on screen. A held question Polymarket has
 * resolved is paid out by asking the server once.
 */
export function usePredict(now: number, also?: string, enabled = true) {
  const { paperSigner } = useSigningWallet();
  const owner = enabled ? paperSigner?.address ?? null : null;
  const [markets, setMarkets] = useState<PredictMarket[] | null>(null);
  const [read, setRead] = useState<{ owner: string; account: PredictAccountView } | null>(null);
  const account = read && read.owner === owner ? read.account : null;
  const ids = useMemo(() => [...new Set([...(account?.stakes.map((s) => s.marketId) ?? []), ...(also ? [also] : [])])].sort().join(","), [account, also]);
  const settling = useRef(new Set<string>());

  const every = also && markets?.find((m) => m.id === also)?.upDown ? ROUND_EVERY_MS : EVERY_MS;

  const loadMarkets = useCallback(async () => {
    try {
      const r = await fetch(`/api/predict/markets?ids=${ids}`, { cache: "no-store" });
      if (!r.ok) throw new Error("no markets");
      setMarkets(((await r.json()) as { markets?: PredictMarket[] }).markets ?? []);
    } catch {
      setMarkets((was) => was ?? []);
    }
  }, [ids]);

  const loadAccount = useCallback(async () => {
    if (!owner) return;
    try {
      setRead({ owner, account: await readPredictAccount(owner) });
    } catch {
      // the account shows as it was; the next read tries again
    }
  }, [owner]);

  useEffect(() => {
    if (!enabled) return;
    const tick = () => {
      if (document.visibilityState === "hidden") return;
      void loadMarkets();
      void loadAccount();
    };
    tick();
    const id = window.setInterval(tick, every);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [loadMarkets, loadAccount, every, enabled]);

  const holdings = useMemo<Holding[]>(
    () =>
      (account?.stakes ?? []).map((s) => {
        const m = markets?.find((x) => x.id === s.marketId);
        const each = !m ? null : m.winner ? (m.winner === "void" ? 0.5 : m.winner === s.side ? 1 : 0) : sharePrice(m, s.side, "sell");
        return { ...s, worth: each === null ? s.cost : s.shares * each };
      }),
    [account, markets],
  );

  // What Polymarket has resolved is paid into the balance.
  useEffect(() => {
    if (!owner) return;
    const due = holdings.filter((h) => markets?.find((m) => m.id === h.marketId)?.winner && !settling.current.has(`${owner}:${h.marketId}`));
    if (due.length === 0) return;
    for (const h of due) settling.current.add(`${owner}:${h.marketId}`);
    void fetch("/api/predict/settle", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ trader: owner }) })
      .then(() => loadAccount())
      .catch(() => {});
  }, [owner, holdings, markets, loadAccount]);

  const reload = useCallback(async () => {
    await new Promise((r) => setTimeout(r, 1_500));
    await loadAccount();
  }, [loadAccount]);

  return { ready: markets !== null, markets: markets ?? [], holdings, balance: account?.balance ?? null, owner, signer: paperSigner, reload };
}
