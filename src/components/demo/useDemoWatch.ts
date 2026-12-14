"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useDemoBriefs } from "@/components/paper/useDemoBriefs";
import { usePaperAccount } from "@/components/paper/usePaperAccount";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import type { WatchData } from "@/components/useWatchData";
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
  const data = useMemo<WatchData | null>(() => {
    if (!enabled || (!signer && !replayChecked) || reading) return null;
    if (!signer) return { watches: [], alerts: [], max: 1 };
    // Holdings wait for their first prices, so the total doesn't leave them out and then jump.
    if (held.length > 0 && !held.some((h) => briefs[h.mint])) return null;
    const chains = new Map((account?.holdings ?? []).map((h) => [h.mint, h.chain]));
    const view = paperPositions(account?.holdings ?? [], (m) => briefs[m]?.priceUsd ?? null).map((p) => ({ ...p, chain: chains.get(p.mint) }));
    const gain = view.reduce((n, p) => n + (p.value === null ? 0 : p.value - p.cost), 0);
    // A wallet with no demo account yet has the starting balance.
    const cash = account ? usd(account.balance) : 10_000;
    return {
      watches: [{ id: "demo", chain: "solana", wallet: signer.address, name, unit: "USD", rules: {}, view, resultToday: 0, pnl: { "24h": gain, "7d": gain, "30d": gain }, checkedAt: now, lastActivityAt: null, nativeBalance: cash, stableBalance: null, lastError: null }],
      alerts: [],
      max: 1,
    };
  }, [enabled, signer, replayChecked, reading, account, held, briefs, name, now]);
  return { data, now, failed: false, reload: async () => retry() };
}
