"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PerpMarket } from "@/lib/perps/markets.ts";
import type { AccountView } from "@/lib/perps/paper.ts";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { parseAction, perpMessage, type PerpAction } from "@/lib/perps/signed.ts";
import { usePerpsWallet } from "@/lib/perps/wallet.ts";

/** A one-time value for a signed order, so the same signature cannot place it twice. */
function newNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** How often the account and the markets are read again while the screen is open and in view: positions move with the market. */
const EVERY_MS = 10_000;

/**
 * The signed-in account's paper perps and Hyperliquid's markets, read when the screen opens and every few seconds while it is in view. `act` sends an order and answers
 * with what went wrong, or null when it went through (the account is then the new one).
 *
 * Each of the person's EVM wallets (Privy's) has its own paper perps account: `wallet` is the one in use, `wallets` all of them and `chooseWallet` switches. Every order is
 * signed by that wallet first. A login with no EVM wallet trades its one account without signing.
 */
export function usePaperPerps() {
  const { evmWallets, signEvm, replayChecked } = useSigningWallet();
  const [wallet, chooseWallet] = usePerpsWallet(evmWallets);
  // Until Privy has said which wallets there are, which account to read is not known yet.
  const known = replayChecked;
  const query = wallet ? `?wallet=${wallet}` : "";
  const [account, setAccount] = useState<AccountView | null>(null);
  const [markets, setMarkets] = useState<PerpMarket[] | null>(null);
  const [failed, setFailed] = useState(false);
  /** Counts reads and orders: a read's answer is used only if nothing was read or ordered after it started, so a slow read never puts back the account an order replaced. */
  const seq = useRef(0);
  /** The account the last order left, read right after `act` (the state has not been drawn yet then). */
  const after = useRef<AccountView | null>(null);

  const load = useCallback(async () => {
    if (!known) return;
    const mine = ++seq.current;
    try {
      const [a, m] = await Promise.all([fetch(`/api/perps/paper${query}`, { cache: "no-store" }), fetch("/api/perps/markets", { cache: "no-store" })]);
      const aj = (await a.json().catch(() => null)) as { account?: AccountView } | null;
      const mj = (await m.json().catch(() => null)) as { markets?: PerpMarket[] } | null;
      if (m.ok && mj?.markets) setMarkets(mj.markets);
      if (mine !== seq.current) return;
      if (a.ok && aj?.account) setAccount(aj.account);
      setFailed(!a.ok || !aj?.account);
    } catch {
      if (mine === seq.current) setFailed(true);
    }
  }, [known, query]);

  // Another wallet chosen: its own account is read, and the last one's is not shown meanwhile.
  const shown = useRef(query);
  useEffect(() => {
    if (shown.current === query) return;
    shown.current = query;
    seq.current++;
    const id = setTimeout(() => setAccount(null), 0);
    return () => clearTimeout(id);
  }, [query]);

  useEffect(() => {
    let id: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (id) clearInterval(id);
      id = setInterval(() => document.visibilityState === "visible" && void load(), EVERY_MS);
    };
    const first = setTimeout(() => void load(), 0);
    start();
    const onShow = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      clearTimeout(first);
      if (id) clearInterval(id);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [load]);

  const act = useCallback(async (action: PerpAction): Promise<string | null> => {
    let body: object = action;
    if (wallet) {
      // The wallet signs the order as it will be read on the server, so what it approved is exactly what is placed.
      const order = parseAction(action);
      if (!order || !signEvm) return "Your wallet isn't ready. Try again in a moment.";
      const time = Math.floor(Date.now() / 1000);
      const nonce = newNonce();
      let signature: string;
      try {
        signature = await signEvm(wallet, perpMessage(order, wallet, time, nonce));
      } catch {
        return "Not signed, so nothing was placed.";
      }
      body = { ...order, wallet, time, nonce, signature };
    }
    seq.current++;
    try {
      const res = await fetch("/api/perps/paper", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const j = (await res.json().catch(() => null)) as { account?: AccountView; error?: string } | null;
      // The account after the order is the newest there is: it is used, and any read still on its way is dropped.
      if (j?.account) {
        seq.current++;
        after.current = j.account;
        setAccount(j.account);
      }
      return res.ok ? null : (j?.error ?? "That didn't go through. Try again.");
    } catch {
      return "Check your connection, then try again.";
    }
  }, [wallet, signEvm]);

  const byName = useMemo(() => new Map((markets ?? []).map((m) => [m.name, m])), [markets]);
  const retry = useCallback(() => {
    setFailed(false);
    void load();
  }, [load]);

  const lastAfterOrder = useCallback(() => after.current, []);

  return { account, markets, byName, failed, act, retry, lastAfterOrder, wallet, wallets: evmWallets, chooseWallet };
}
