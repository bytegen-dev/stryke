"use client";

import { useEffect, useMemo, useState, type ComponentProps } from "react";
import { TokenChart } from "@/components/TokenChart";
import { usePaperAccount } from "@/components/paper/usePaperAccount";
import { closedPaperTrades, fetchPaperHistory, type DemoHistory } from "@/lib/paper/history.ts";

/** A token's chart on its demo page: the same chart, with a square for each of the demo account's buys and sells of this token. */
export function PaperTokenChart(props: Omit<ComponentProps<typeof TokenChart>, "fills">) {
  const { address, chain } = props;
  const { account, signer } = usePaperAccount();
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
    const open = (account?.holdings ?? []).filter((h) => h.chain === chain && same(h.mint)).map((h) => ({ side: "long" as const, openedAt: h.openedAt }));
    const read = history?.key === key ? history?.read : null;
    const lastReset = read?.resets.length ? Math.max(...read.resets) : -1;
    const closed = read
      ? closedPaperTrades(read.trades.filter((t) => t.order > lastReset))
          .filter((c) => c.chain === chain && same(c.mint) && c.openedAt !== null && c.closedAt !== null)
          .map((c) => ({ side: "long" as const, openedAt: c.openedAt as number, closedAt: c.closedAt as number }))
      : [];
    return { open, closed };
  }, [account, history, key, chain, address]);

  return <TokenChart {...props} fills={fills} />;
}
