"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState, type ComponentProps } from "react";
import { TokenChart } from "@/components/TokenChart";
import { usePaperAccount } from "@/components/paper/usePaperAccount";
import { useMoney } from "@/components/SettingsProvider";
import { compactCount, tokenFills } from "@/lib/fillRows.ts";
import { closedPaperTrades, fetchPaperHistory, type DemoHistory } from "@/lib/paper/history.ts";
import { usd } from "@/lib/paper/program.ts";
import { rawToWhole } from "@/lib/paper/trade.ts";

/** A token's chart on its demo page: the same chart, with a square for each of the demo account's buys and sells of this token. */
export function PaperTokenChart(props: Omit<ComponentProps<typeof TokenChart>, "fills">) {
  const { address, chain } = props;
  const { account, signer } = usePaperAccount();
  const pf = useTranslations("perps");
  const money = useMoney();
  const [history, setHistory] = useState<{ key: string; read: DemoHistory | null } | null>(null);
  // The history is read again only when a trade is made or the account is reset, not each time the account is looked at.
  const key = account ? `${account.address}:${account.tradeCount}:${account.resetCount}` : null;
  useEffect(() => {
    if (!account || !key) return;
    let alive = true;
    void fetchPaperHistory(account.address, signer?.address ?? "").then(
      (read) => alive && setHistory({ key, read }),
      () => alive && setHistory({ key, read: null }),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- it runs when the trade count or resets change, not for each new read of the account
  }, [key, signer?.address]);

  const fills = useMemo(() => {
    const same = (a: string) => (chain === "solana" ? a === address : a.toLowerCase() === address.toLowerCase());
    const open = (account?.holdings ?? []).filter((h) => h.chain === chain && same(h.mint)).map((h) => {
      const tokens = rawToWhole(h.amount, h.decimals);
      return { openedAt: h.openedAt, cost: usd(h.cost), tokens, unit: "USD" as const, price: tokens > 0 ? usd(h.cost) / tokens : null };
    });
    const read = history?.key === key ? history?.read : null;
    const lastReset = read?.resets.length ? Math.max(...read.resets) : -1;
    const closed = read
      ? closedPaperTrades(read.trades.filter((t) => t.order > lastReset))
          .filter((c) => c.chain === chain && same(c.mint) && c.openedAt !== null && c.closedAt !== null)
          .map((c) => ({ openedAt: c.openedAt as number, closedAt: c.closedAt as number, invested: usd(c.invested), received: usd(c.received), result: usd(c.result), unit: "USD" as const }))
      : [];
    return tokenFills(open, closed, (w) => pf(w), money, compactCount);
  }, [account, history, key, chain, address, pf, money]);

  return <TokenChart {...props} fills={fills} />;
}
