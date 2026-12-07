"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { approveAgent, withdraw as withdrawAction } from "@/lib/perps/hyperliquid.ts";
import { tradesLive, type LiveAccountView } from "@/lib/perps/live.ts";
import type { PerpMarket } from "@/lib/perps/markets.ts";
import type { PerpAction } from "@/lib/perps/signed.ts";
import { usePerpsWallet } from "@/lib/perps/wallet.ts";
import { EvmCancelled } from "@/lib/wallet/evm.ts";

/** How often the account is read again while the screen is open and in view. */
const EVERY_MS = 10_000;

const declined = (e: unknown) => e instanceof EvmCancelled || /reject|declin|denied|cancel|closed/i.test(e instanceof Error ? e.message : "");

/**
 * The live Hyperliquid account of the EVM wallet chosen (the same choice as paper perps), and Hyperliquid's markets, read when the screen opens and every few seconds while
 * it is in view. `act` places an order the way paper perps does, answering with what went wrong or null. `turnOn` has the wallet approve a trading key, once; `withdraw` has
 * it sign a withdrawal to itself.
 */
export function useLivePerps() {
  const { evmWallets, evmSignerFor, replayChecked } = useSigningWallet();
  const [wallet, chooseWallet] = usePerpsWallet(evmWallets);
  const [account, setAccount] = useState<LiveAccountView | null>(null);
  const [ready, setReady] = useState(false);
  const [available, setAvailable] = useState(true);
  const [markets, setMarkets] = useState<PerpMarket[] | null>(null);
  const [failed, setFailed] = useState(false);
  /** Something to know after an order that went through (its stop wasn't set, say). */
  const [note, setNote] = useState<string | null>(null);
  const seq = useRef(0);
  const after = useRef<LiveAccountView | null>(null);

  const load = useCallback(async () => {
    if (!replayChecked || !wallet) return;
    const mine = ++seq.current;
    try {
      const a = await fetch(`/api/perps/live?wallet=${wallet}`, { cache: "no-store" });
      const aj = (await a.json().catch(() => null)) as { account?: LiveAccountView; ready?: boolean; available?: boolean } | null;
      if (mine !== seq.current) return;
      if (a.ok && aj?.account) {
        setAccount(aj.account);
        setReady(aj.ready === true);
        setAvailable(aj.available !== false);
      }
      setFailed(!a.ok || !aj?.account);
    } catch {
      if (mine === seq.current) setFailed(true);
    }
  }, [replayChecked, wallet]);

  // The markets are public, so they are read whether or not a wallet is set up (the search window lists them either way).
  useEffect(() => {
    const read = async () => {
      try {
        const m = await fetch("/api/perps/markets", { cache: "no-store" });
        const mj = (await m.json().catch(() => null)) as { markets?: PerpMarket[] } | null;
        if (m.ok && mj?.markets) setMarkets(mj.markets);
      } catch {
        // The next read tries again.
      }
    };
    const first = setTimeout(() => void read(), 0);
    const id = setInterval(() => document.visibilityState === "visible" && void read(), EVERY_MS);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);

  // Another wallet chosen: its own account is read, and the last one's is not shown meanwhile.
  const shown = useRef(wallet);
  useEffect(() => {
    if (shown.current === wallet) return;
    shown.current = wallet;
    seq.current++;
    const id = setTimeout(() => {
      setAccount(null);
      setNote(null);
    }, 0);
    return () => clearTimeout(id);
  }, [wallet]);

  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    const id = setInterval(() => document.visibilityState === "visible" && void load(), EVERY_MS);
    const onShow = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      clearTimeout(first);
      clearInterval(id);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [load]);

  const act = useCallback(
    async (action: PerpAction): Promise<string | null> => {
      if (!wallet) return "Choose a wallet first.";
      seq.current++;
      setNote(null);
      try {
        const res = await fetch("/api/perps/live", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...action, wallet }) });
        const j = (await res.json().catch(() => null)) as { account?: LiveAccountView | null; error?: string; note?: string | null } | null;
        if (j?.account) {
          seq.current++;
          after.current = j.account;
          setAccount(j.account);
        }
        if (res.status === 409) setReady(false);
        if (res.ok && j?.note) setNote(j.note);
        return res.ok ? null : (j?.error ?? "That didn't go through. Try again.");
      } catch {
        return "Check your connection, then look at your positions before trying again.";
      }
    },
    [wallet],
  );

  /** Has the wallet approve a trading key for Stryke. Answers what went wrong, or null once trading is on. */
  const turnOn = useCallback(async (): Promise<string | null> => {
    const signer = wallet ? evmSignerFor(wallet) : null;
    if (!wallet || !signer) return "Your wallet isn't ready. Try again in a moment.";
    try {
      const start = await fetch("/api/perps/live/key", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet, step: "start" }) });
      const s = (await start.json().catch(() => null)) as { agentAddress?: string; nonce?: number; error?: string } | null;
      if (!start.ok || !s?.agentAddress || !s.nonce) return s?.error ?? "Trading couldn't be turned on. Try again.";
      const signature = await signer.signTypedData(approveAgent(s.agentAddress, s.nonce).typedData);
      const done = await fetch("/api/perps/live/key", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet, step: "approve", nonce: s.nonce, signature }) });
      const d = (await done.json().catch(() => null)) as { error?: string } | null;
      if (!done.ok) return d?.error ?? "Trading couldn't be turned on. Try again.";
      setReady(true);
      void load();
      return null;
    } catch (e) {
      return declined(e) ? "You declined it in your wallet, so trading wasn't turned on." : "Trading couldn't be turned on. Try again.";
    }
  }, [wallet, evmSignerFor, load]);

  /** Has the wallet sign a withdrawal of `amount` USDC to itself on Arbitrum. Answers what went wrong, or null once Hyperliquid has it. */
  const withdraw = useCallback(
    async (amount: string): Promise<string | null> => {
      const signer = wallet ? evmSignerFor(wallet) : null;
      if (!wallet || !signer) return "Your wallet isn't ready. Try again in a moment.";
      const time = Date.now();
      try {
        const signature = await signer.signTypedData(withdrawAction(wallet, amount, time).typedData);
        const res = await fetch("/api/perps/live/withdraw", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet, amount, time, signature }) });
        const j = (await res.json().catch(() => null)) as { error?: string } | null;
        if (!res.ok) return j?.error ?? "The withdrawal didn't go through. Try again.";
        void load();
        return null;
      } catch (e) {
        return declined(e) ? "You declined it in your wallet, so nothing was withdrawn." : "The withdrawal didn't go through. Try again.";
      }
    },
    [wallet, evmSignerFor, load],
  );

  // Every market with a number trades live, the stock markets too.
  const liveMarkets = useMemo(() => (markets ? markets.filter((m) => tradesLive(m)) : null), [markets]);
  const byName = useMemo(() => new Map((markets ?? []).map((m) => [m.name, m])), [markets]);
  const retry = useCallback(() => {
    setFailed(false);
    void load();
  }, [load]);
  const lastAfterOrder = useCallback(() => after.current, []);

  return { account, ready, available, markets: liveMarkets, byName, failed, note, clearNote: () => setNote(null), act, turnOn, withdraw, retry, lastAfterOrder, wallet, wallets: evmWallets, chooseWallet, known: replayChecked };
}
