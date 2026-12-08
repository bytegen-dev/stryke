"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { addDemoFeed } from "@/components/paper/demoFeedStore";
import { useJupiterWallet } from "@/components/perps/useJupiterWallet";
import { useSettings } from "@/components/SettingsProvider";
import { useMe } from "@/components/useMe";
import { ALERT_KINDS } from "@/lib/alertKinds.ts";
import { evaluatePredict } from "@/lib/predict/alerts.ts";
import type { LivePosition } from "@/lib/predict/live.ts";
import { playChime } from "@/lib/sound.ts";
import { pushToast } from "@/lib/toasts.ts";

const KEY = "stryke-predict-alerts-fired";
const EVERY_MS = 60_000;

/** Watches the person's live prediction positions: tells them once when one is down 30%, up 50% or ready to collect. Kept for the Alerts screen and the bell, with a pop-up when those are on. */
export function PredictAlertsHost() {
  const t = useTranslations("predict");
  const { address } = useJupiterWallet();
  const { settings } = useSettings();
  const owner = useMe()?.account.id ?? null;
  const latest = useRef({ settings, t });
  useEffect(() => {
    latest.current = { settings, t };
  });
  useEffect(() => {
    if (!address || !owner) return;
    const run = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch(`/api/predict/live/positions?wallet=${address}`, { cache: "no-store" });
        if (!r.ok) return;
        const positions = ((await r.json()) as { positions: LivePosition[] }).positions;
        const store = JSON.parse(localStorage.getItem(KEY) ?? "null") as { owner: string; fired: string[] } | null;
        const out = evaluatePredict(positions, store?.owner === owner ? store.fired : []);
        localStorage.setItem(KEY, JSON.stringify({ owner, fired: out.fired }));
        if (out.alerts.length === 0) return;
        const { settings: set, t: tt } = latest.current;
        const now = Math.floor(Date.now() / 1000);
        const titled = out.alerts.map((a) => ({ ...a, title: tt(a.what === "loss" ? "alertLoss" : a.what === "gain" ? "alertGain" : "alertClaim", { pct: a.pct }), body: a.name, at: now, link: "/predict" }));
        addDemoFeed(owner, titled);
        if (!set.popups) return;
        for (const a of titled.slice(0, 3)) pushToast({ id: `predict-alert:${a.key}`, title: a.title, body: a.body, tone: a.severity === "alert" ? "bad" : ALERT_KINDS[a.kind].tone, kind: a.kind, href: "/predict", silent: true });
        if (set.sound) void playChime(titled.some((a) => a.severity === "alert") ? "bad" : "warn", set.volume);
      } catch {
        /* try again next time */
      }
    };
    const first = setTimeout(() => void run(), 2000);
    const id = window.setInterval(() => void run(), EVERY_MS);
    return () => {
      clearTimeout(first);
      window.clearInterval(id);
    };
  }, [address, owner]);
  return null;
}
