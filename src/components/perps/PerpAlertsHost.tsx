"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { addDemoFeed } from "@/components/paper/demoFeedStore";
import { setPerpAlerts, usePerpAlerts, type PerpScope } from "@/components/perps/perpAlertsStore";
import { useLivePerps } from "@/components/perps/useLivePerps";
import { usePaperPerps } from "@/components/perps/usePaperPerps";
import { useSettings } from "@/components/SettingsProvider";
import { useMe } from "@/components/useMe";
import { ALERT_KINDS } from "@/lib/alertKinds.ts";
import type { AccountView } from "@/lib/perps/paper.ts";
import { paperPerpHref } from "@/lib/paper/link.ts";
import { evaluatePerps } from "@/lib/perps/rules.ts";
import { playChime } from "@/lib/sound.ts";
import { pushToast } from "@/lib/toasts.ts";

/** Checks an account's open positions against its rules each time the account is read, and tells the person when one meets a rule. */
export function PerpAlertsCheck({ scope, account }: { scope: PerpScope; account: AccountView | null }) {
  const t = useTranslations("perps");
  const state = usePerpAlerts(scope);
  const live = scope === "live" || scope === "jupLive";
  const { settings } = useSettings();
  const owner = useMe()?.account.id ?? null;
  const latest = useRef({ state, settings, owner });
  useEffect(() => {
    latest.current = { state, settings, owner };
  });
  useEffect(() => {
    const { state: s, settings: set, owner: me } = latest.current;
    if (!account || !me) return;
    const now = Math.floor(Date.now() / 1000);
    const watched = account.positions.map((p) => ({ id: p.id, symbol: p.symbol, side: p.side, openedAt: p.openedAt, markPx: p.markPx, liquidationPx: p.liquidationPx, stopPx: p.stopPx, roePct: p.roePct }));
    const before = s.owner === me ? s.fired : [];
    const out = evaluatePerps(watched, s.rules, before, now);
    if (s.owner !== me || out.fired.length !== before.length || out.fired.some((k, i) => k !== before[i])) setPerpAlerts(scope, { fired: out.fired, owner: me });
    // Each alert is kept for the Alerts screen and the bell, whether or not the pop-up is on. Its market's name leads to that market.
    addDemoFeed(
      me,
      out.alerts.map((a) => {
        const p = account.positions.find((x) => a.key.startsWith(`${x.id}:`));
        const link = p ? (live ? `/perps?market=${encodeURIComponent(p.market)}` : paperPerpHref(p.market)) : undefined;
        return { ...a, title: t(live ? "liveAlert" : "demoAlert", { title: a.title }), link, ticker: p?.symbol };
      }),
    );
    if (out.alerts.length === 0 || !set.popups) return;
    const href = live ? "/perps" : "/demo?tab=perps";
    for (const a of out.alerts.slice(0, 3)) {
      pushToast({ id: `perp-alert:${scope}:${a.key}`, title: t(live ? "liveAlert" : "demoAlert", { title: a.title }), body: a.body, tone: a.severity === "alert" ? "bad" : ALERT_KINDS[a.kind].tone, kind: a.kind, href, silent: true });
    }
    if (set.sound) void playChime(out.alerts.some((a) => a.severity === "alert") ? "bad" : "warn", set.volume);
  }, [account, scope, live, t]);
  return null;
}

function Demo() {
  return <PerpAlertsCheck scope="demo" account={usePaperPerps().account} />;
}

function Live() {
  return <PerpAlertsCheck scope="live" account={useLivePerps().account} />;
}

/** Looks at the perps accounts for the rules their owner turned on. Each part is only mounted while its alerts are on, so nothing is read for a switch that is off. */
export function PerpAlertsHost() {
  const demo = usePerpAlerts("demo").on;
  const live = usePerpAlerts("live").on;
  return (
    <>
      {demo && <Demo />}
      {live && <Live />}
    </>
  );
}
