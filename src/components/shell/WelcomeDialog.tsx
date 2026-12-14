"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { AgentWalletVisual, CoinsVisual, JournalVisual, PaperMoneyVisual, PerpsOverviewVisual, RulesVisual, WalletVisual } from "@/components/shell/IntroVisuals";
import { IntroDialog, type IntroStep, introSeen } from "@/components/shell/IntroDialog";

/** Where the first-run intro is remembered as seen. Other intros wait for it, so two never open at once. */
export const WELCOME_KEY = "replay:welcomed";
/** Sent when the first-run intro closes. */
export const WELCOME_CLOSED_EVENT = "replay:welcome-closed";

const VISUALS = [undefined, AgentWalletVisual, WalletVisual, RulesVisual, CoinsVisual, PerpsOverviewVisual, PaperMoneyVisual, JournalVisual];

/** The first-run intro: what the app does, one part at a step. It opens once for a new visitor, and again from the sidebar. */
export function WelcomeDialog({ open, onClose, onAutoOpen }: { open: boolean; onClose: () => void; onAutoOpen: () => void }) {
  const t = useTranslations("intro");
  const steps: IntroStep[] = VISUALS.map((visual, i) => ({ title: i === 0 ? "Stryke CoTrader™" : t(`w${i}Title`), text: t(`w${i}Text`), visual }));
  useEffect(() => {
    if (!introSeen(WELCOME_KEY)) onAutoOpen();
  }, [onAutoOpen]);
  return (
    <IntroDialog
      open={open}
      onClose={() => {
        onClose();
        window.dispatchEvent(new Event(WELCOME_CLOSED_EVENT));
      }}
      steps={steps}
      label={t("welcomeLabel")}
      finish={t("welcomeFinish")}
      storageKey={WELCOME_KEY}
    />
  );
}
