"use client";

import { useEffect } from "react";
import { AlertsVisual, RulesVisual, WalletVisual } from "@/components/shell/IntroVisuals";
import { IntroDialog, type IntroStep, introSeen } from "@/components/shell/IntroDialog";

/** Where the first-run intro is remembered as seen. Other intros wait for it, so two never open at once. */
export const WELCOME_KEY = "replay:welcomed";
/** Sent when the first-run intro closes. */
export const WELCOME_CLOSED_EVENT = "replay:welcome-closed";

const STEPS: IntroStep[] = [
  {
    title: "Replay CoTrader™",
    text: "Your CoTrader watches your wallet with you and tells you when your own rules say to act.",
  },
  {
    title: "It follows the wallet you trade with",
    text: "Connect your wallet, or watch it by its address. The CoTrader reads your trades, tracks each position, and sets what you put in against what it is worth now.",
    visual: WalletVisual,
  },
  {
    title: "It holds you to your own rules",
    text: "Set a stop, trim levels, a daily target and a daily loss limit. When one is met it tells you, once. It never sells for you.",
    visual: RulesVisual,
  },
  {
    title: "It tells you wherever you are",
    text: "Alerts land in the app and on your phone, even when the app is closed. Soon: Telegram, text commands, and agents that trade inside limits you sign.",
    visual: AlertsVisual,
  },
];

/** The first-run intro: what the CoTrader does. It opens once for a new visitor, and again from the sidebar. */
export function WelcomeDialog({ open, onClose, onAutoOpen }: { open: boolean; onClose: () => void; onAutoOpen: () => void }) {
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
      steps={STEPS}
      label="Welcome to Replay CoTrader"
      finish="Get started"
      storageKey={WELCOME_KEY}
    />
  );
}
