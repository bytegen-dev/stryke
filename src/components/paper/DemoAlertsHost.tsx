"use client";

import { useEffect, useRef, useState } from "react";
import { useSettings } from "@/components/SettingsProvider";
import { useMe } from "@/components/useMe";
import { setDemoAlerts, useDemoAlerts } from "@/components/paper/demoAlertsStore";
import { addDemoFeed } from "@/components/paper/demoFeedStore";
import { usePaperAccount } from "@/components/paper/usePaperAccount";
import { ALERT_KINDS } from "@/lib/alertKinds.ts";
import { checkDemo } from "@/lib/paper/alerts.ts";
import { paperTokenHref } from "@/lib/paper/link.ts";
import { rawToWhole } from "@/lib/paper/trade.ts";
import { usd } from "@/lib/paper/program.ts";
import { shortMint } from "@/lib/format.ts";
import { BATCH_MAX, type TokenBrief } from "@/lib/tokens/batch.ts";
import { playChime } from "@/lib/sound.ts";
import { pushToast } from "@/lib/toasts.ts";

/** How often the demo account and its prices are looked at while alerts are on. */
const EVERY_MS = 60_000;

/** The chains' prices for the tokens held, by address (an EVM address in lower case). */
async function pricesFor(held: { mint: string; chain: string }[]): Promise<Record<string, TokenBrief>> {
  const out: Record<string, TokenBrief> = {};
  const chains = [...new Set(held.map((h) => h.chain))];
  await Promise.all(
    chains.map(async (chain) => {
      const mints = [...new Set(held.filter((h) => h.chain === chain).map((h) => h.mint))];
      for (let i = 0; i < mints.length; i += BATCH_MAX) {
        try {
          const res = await fetch(`/api/tokens/batch?mints=${mints.slice(i, i + BATCH_MAX).join(",")}${chain === "solana" ? "" : `&chain=${chain}`}`);
          if (!res.ok) continue;
          const j = (await res.json()) as { tokens: Record<string, TokenBrief> };
          for (const [k, v] of Object.entries(j.tokens)) out[k] = out[k.toLowerCase()] = v;
        } catch {
          /* looked at again next time */
        }
      }
    }),
  );
  return out;
}

/** Looks at the demo account once a minute and tells the person when a demo position meets one of their rules. Only mounted while the alerts are on. */
function Watcher() {
  const { account, again } = usePaperAccount();
  const state = useDemoAlerts();
  const owner = useMe()?.account.id ?? null;
  const { settings } = useSettings();
  const shown = useRef(settings);
  const latest = useRef(state);
  const who = useRef(owner);
  useEffect(() => {
    shown.current = settings;
    latest.current = state;
    who.current = owner;
  });
  const [prices, setPrices] = useState<Record<string, TokenBrief> | null>(null);

  useEffect(() => {
    const id = setInterval(again, EVERY_MS);
    return () => clearInterval(id);
  }, [again]);

  useEffect(() => {
    if (!account) return;
    let alive = true;
    void (async () => {
      const p = await pricesFor(account.holdings.map((h) => ({ mint: h.mint, chain: h.chain })));
      if (alive) setPrices(p);
    })();
    return () => {
      alive = false;
    };
  }, [account]);

  // The prices are asked for again each time the account is read, which is once a minute.
  useEffect(() => {
    const me = who.current;
    if (!account || !prices || !me) return;
    const now = Math.floor(Date.now() / 1000);
    const positions = account.holdings.flatMap((h) => {
      const price = prices[h.mint]?.priceUsd ?? prices[h.mint.toLowerCase()]?.priceUsd ?? null;
      if (price === null) return [];
      const brief = prices[h.mint] ?? prices[h.mint.toLowerCase()];
      return [{ mint: h.mint, symbol: brief?.symbol || shortMint(h.mint), cost: usd(h.cost), value: rawToWhole(h.amount, h.decimals) * price, openedAt: h.openedAt }];
    });
    const { alerts, memory } = checkDemo(positions, latest.current.rules, latest.current.owner === me ? latest.current.memory : { positions: {}, day: null }, now);
    setDemoAlerts({ memory, owner: me });
    // Every alert is kept for the Alerts screen and the bell, with the pop-up and the chime on or off.
    // The coin's name in each leads to its demo page.
    addDemoFeed(
      me,
      alerts.map((a) => {
        const h = account.holdings.find((x) => x.mint === a.mint);
        return { ...a, title: `Demo: ${a.title}`, link: a.mint ? paperTokenHref(a.mint, undefined, h?.chain) : undefined };
      }),
    );
    if (alerts.length === 0 || !shown.current.popups) return;
    for (const a of alerts.slice(0, 3)) {
      const kind = ALERT_KINDS[a.kind];
      pushToast({ id: `demo-alert:${a.key}:${a.at}`, title: `Demo: ${a.title}`, body: a.body, tone: a.severity === "alert" ? "bad" : kind.tone, kind: a.kind, href: "/demo", silent: true });
    }
    if (shown.current.sound) void playChime(alerts.some((a) => a.severity === "alert") ? "bad" : "warn", shown.current.volume);
  }, [account, prices]);

  return null;
}

export function DemoAlertsHost() {
  const { on } = useDemoAlerts();
  return on ? <Watcher /> : null;
}
