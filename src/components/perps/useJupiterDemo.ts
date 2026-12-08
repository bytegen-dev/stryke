"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { PerpMarket } from "@/lib/perps/markets.ts";
import type { AccountView } from "@/lib/perps/paper.ts";
import { useJupiterWallet } from "@/components/perps/useJupiterWallet";
import { addDemoFeed } from "@/components/paper/demoFeedStore";
import { useMe } from "@/components/useMe";
import { shortMint } from "@/lib/format.ts";
import { paperPerpHref } from "@/lib/paper/link.ts";
import type { WatchEvent } from "@/lib/perps/jupiterCopy.ts";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { demoOrderMessage } from "@/lib/perps/demoSign.ts";
import { parseAction, type PerpAction } from "@/lib/perps/signed.ts";

const EVERY_MS = 10_000;
const toBase64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));

/**
 * The signed-in person's Jupiter demo account, kept on the server and priced at Jupiter's prices. It has the same shape as `usePaperPerps`, so one screen draws both. Orders
 * are confirmed by the wallet: it signs a message naming the order (no transaction, no cost), and the server checks it.
 */
export function useJupiterDemo(enabled = true) {
  const { replayChecked } = useSigningWallet();
  const { signer } = useJupiterWallet();
  const me = useMe()?.account.id ?? null;
  const [account, setAccount] = useState<AccountView | null>(null);
  const [markets, setMarkets] = useState<PerpMarket[] | null>(null);
  const [failed, setFailed] = useState(false);

  const call = useCallback(async (body?: PerpAction): Promise<string | null> => {
    try {
      let payload: string | undefined;
      if (body) {
        if (!signer?.signMessage) return "Your wallet can't confirm this order. Connect a wallet that can sign messages.";
        const action = parseAction(body) ?? body;
        const nonce = crypto.randomUUID();
        const ts = Math.floor(Date.now() / 1000);
        let signature: string;
        try {
          signature = toBase64(await signer.signMessage(new TextEncoder().encode(demoOrderMessage(action, nonce, ts))));
        } catch {
          return "The wallet didn't confirm. Nothing was changed.";
        }
        payload = JSON.stringify({ ...action, auth: { wallet: signer.address, nonce, ts, signature } });
      }
      const res = await fetch("/api/perps/jupiter", { cache: "no-store", ...(payload && { method: "POST", headers: { "content-type": "application/json" }, body: payload }) });
      const json = (await res.json()) as { account?: AccountView; markets?: PerpMarket[]; events?: WatchEvent[]; error?: string };
      if (json.account) {
        // What the traders being watched did since the last look: each goes to the alerts, once.
        if (json.events?.length && me) {
          addDemoFeed(
            me,
            json.events.map((e) => ({
              key: e.key,
              kind: "opened" as const,
              severity: "warn" as const,
              at: e.at,
              ticker: e.market,
              link: paperPerpHref(e.market),
              title: e.action === "opened" ? `${shortMint(e.lead)} opened a ${e.market} ${e.side}` : `${shortMint(e.lead)} closed a ${e.market} ${e.side}`,
              body: e.action === "opened" ? `They hold about $${Math.round(e.sizeUsd).toLocaleString("en-US")} of it on Jupiter.` : "They no longer hold that position on Jupiter.",
            })),
          );
        }
        setAccount(json.account);
        setMarkets(json.markets ?? null);
        setFailed(false);
        return null;
      }
      if (!body) setFailed(true);
      return json.error ?? "That didn't go through. Try again.";
    } catch {
      if (!body) setFailed(true);
      return "That didn't go through. Try again.";
    }
  }, [signer, me]);

  useEffect(() => {
    if (!enabled) return;
    const first = setTimeout(() => void call(), 0);
    const id = setInterval(() => document.visibilityState === "visible" && void call(), EVERY_MS);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [enabled, call]);

  const byName = useMemo(() => new Map((markets ?? []).map((m) => [m.name, m])), [markets]);
  const act = useCallback((action: PerpAction) => call(action), [call]);
  const retry = useCallback(() => {
    setFailed(false);
    void call();
  }, [call]);
  const lastAfterOrder = useCallback(() => account, [account]);
  return { account, markets, byName, failed, act, retry, lastAfterOrder, opened: Boolean(account), needsWallet: replayChecked && !signer };
}
