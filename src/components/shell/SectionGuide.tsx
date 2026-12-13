"use client";

import { Bot, ListChecks, Trophy, Wallet, BellRing } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useState } from "react";
import type { IconComponent } from "@/components/kit/kit";
import { IntroDialog, type IntroStep, autoOpenIntro, introSeen } from "@/components/shell/IntroDialog";
import { AgentsVisual, AgentWalletVisual, JournalVisual, PerpsCoTraderVisual, AlertsVisual, CallsVisual, RulesVisual, TradesVisual, WalletVisual, WatchVisual } from "@/components/shell/IntroVisuals";
import { PageHeader } from "@/components/shell/PageHeader";
import { WELCOME_CLOSED_EVENT, WELCOME_KEY } from "@/components/shell/WelcomeDialog";

type Part = Pick<IntroStep, "icon" | "visual">;

/** The guides of the screens that have no tabs of their own: the words are in the language files (`intro`) under each prefix (`gw0Title`, `gw0Text`, …, `gwLabel`, `gwFinish`). */
const GUIDES = {
  wallets: { key: "stryke:wallets-guided", prefix: "gw", parts: [{ icon: Wallet }, { visual: WalletVisual }, { visual: WatchVisual }] as Part[] },
  alerts: { key: "stryke:alerts-guided", prefix: "ga", parts: [{ icon: BellRing }, { visual: RulesVisual }, { visual: AlertsVisual }] as Part[] },
  trades: { key: "stryke:trades-guided", prefix: "gt", parts: [{ icon: ListChecks }, { visual: TradesVisual }] as Part[] },
  calls: { key: "stryke:calls-guided", prefix: "gc", parts: [{ icon: Trophy }, { visual: CallsVisual }] as Part[] },
  agents: { key: "stryke:agents-guided", prefix: "gg", parts: [{ icon: Bot as IconComponent }, { visual: AgentsVisual }, { visual: PerpsCoTraderVisual }, { visual: AgentWalletVisual }, { visual: JournalVisual }] as Part[] },
};

export type GuideId = keyof typeof GUIDES;

/**
 * A screen's name and line, with its guide: opened the first time someone comes to the screen (after the app's own intro, if that is still to be seen), and again from "How it works".
 * Skip closes it at any step, and it is not shown again.
 */
export function GuidedHeader({ guide, title, children }: { guide: GuideId; title: ReactNode; children?: string }) {
  const t = useTranslations("intro");
  const { key, prefix, parts } = GUIDES[guide];
  const [open, setOpen] = useState(false);
  const steps: IntroStep[] = parts.map((part, i) => ({ ...part, title: t(`${prefix}${i}Title`), text: t(`${prefix}${i}Text`) }));
  useEffect(() => {
    let cancel = () => {};
    const maybe = () => {
      if (introSeen(WELCOME_KEY) && !introSeen(key)) cancel = autoOpenIntro(() => setOpen(true));
    };
    maybe();
    window.addEventListener(WELCOME_CLOSED_EVENT, maybe);
    return () => {
      cancel();
      window.removeEventListener(WELCOME_CLOSED_EVENT, maybe);
    };
  }, [key]);
  return (
    <>
      <PageHeader title={title} guide={() => setOpen(true)}>{children}</PageHeader>
      <IntroDialog open={open} onClose={() => setOpen(false)} steps={steps} label={t(`${prefix}Label`)} finish={t(`${prefix}Finish`)} storageKey={key} />
    </>
  );
}
