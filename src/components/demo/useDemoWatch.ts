"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useDemoBriefs } from "@/components/paper/useDemoBriefs";
import { usePaperAccount } from "@/components/paper/usePaperAccount";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import type { WatchData } from "@/components/useWatchData";
import { fetchPaperHistory, type DemoHistory } from "@/lib/paper/history.ts";
import { demoWindows } from "@/lib/paper/windows.ts";
import { paperPositions } from "@/lib/paper/positions.ts";
import { usd } from "@/lib/paper/program.ts";

/** The demo account as the screens read a watched wallet: its cash, and what it holds priced now. */
export function useDemoWatch(enabled: boolean) {
  const t = useTranslations("guest");
  const { account, reading, signer, retry } = usePaperAccount(enabled);
  const { replayChecked } = useSigningWallet();
  const [now] = useState(() => Math.floor(Date.now() / 1000));
  const held = useMemo(() => (account?.holdings ?? []).map((h) => ({ mint: h.mint, chain: h.chain })), [account]);
  const briefs = useDemoBriefs(held);
  const name = t("account");
  // What was sold, read from the account's history on the chain: it says when each sale was made, which the windows need.
  const [history, setHistory] = useState<{ key: string; read: DemoHistory | null } | null>(null);
  const key = account && signer ? `${account.address}:${account.tradeCount}:${account.resetCount}` : null;
  useEffect(() => {
    if (!key || !account || !signer) return;
    let alive = true;
    void fetchPaperHistory(account.address, signer.address).then(
      (read) => alive && setHistory({ key, read }),
      () => alive && setHistory({ key, read: null }),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read again when a trade or a reset changes the account, not on every new read of it
  }, [key]);
  const read = history?.key === key ? history : null;
  const data = useMemo<WatchData | null>(() => {
    if (!enabled || (!signer && !replayChecked) || reading) return null;
    if (!signer) return { watches: [], alerts: [], max: 1 };
    // Holdings wait for their first prices, so the total doesn't leave them out and then jump.
    if (held.length > 0 && !held.some((h) => briefs[h.mint])) return null;
    const chains = new Map((account?.holdings ?? []).map((h) => [h.mint, h.chain]));
    const view = paperPositions(account?.holdings ?? [], (m) => briefs[m]?.priceUsd ?? null).map((p) => ({ ...p, chain: chains.get(p.mint) }));
    if (account && !read) return null;
    const lastReset = read?.read?.resets.length ? Math.max(...read.read.resets) : -1;
    const sales = (read?.read?.trades ?? []).filter((x) => x.order > lastReset && x.side === "sell").map((x) => ({ at: x.time, pnl: usd(x.pnl) }));
    const pnl = demoWindows(sales, view.map((p) => ({ openedAt: p.openedAt, pnl: p.value === null ? null : p.value - p.cost })), Math.floor(Date.now() / 1000));
    // A wallet with no demo account yet has the starting balance.
    const cash = account ? usd(account.balance) : 10_000;
    return {
      watches: [{ id: "demo", chain: "solana", wallet: signer.address, name, unit: "USD", rules: {}, view, resultToday: 0, pnl, checkedAt: now, lastActivityAt: null, nativeBalance: cash, stableBalance: null, lastError: null }],
      alerts: [],
      max: 1,
    };
  }, [enabled, signer, replayChecked, reading, account, read, held, briefs, name, now]);
  return { data, now, failed: false, reload: async () => retry() };
}
