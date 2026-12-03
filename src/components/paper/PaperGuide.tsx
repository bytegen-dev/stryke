"use client";

import { FlaskConical } from "lucide-react";
import { useEffect } from "react";
import { IntroDialog, type IntroStep, introSeen } from "@/components/shell/IntroDialog";
import { PaperExitsVisual, PaperLeverageVisual, PaperMoneyVisual, PaperSpotVisual } from "@/components/shell/IntroVisuals";
import { WELCOME_CLOSED_EVENT, WELCOME_KEY } from "@/components/shell/WelcomeDialog";

const KEY = "replay:paper-guided";

const STEPS: IntroStep[] = [
  {
    title: "Paper trading",
    text: "Practice with paper money at real market prices. Nothing here touches your real funds.",
    icon: FlaskConical,
  },
  {
    title: "You start with paper money",
    text: "Spot gives you 100 paper SOL. Perps gives you $10,000 paper USDC. Reset either one whenever you want to start over.",
    visual: PaperMoneyVisual,
  },
  {
    title: "Spot: buy and sell tokens",
    text: "Search for a Solana token, buy it with paper SOL and sell when you choose. Your paper account is on Solana's test network, so your wallet signs each trade, and free test SOL pays the network fee.",
    visual: PaperSpotVisual,
  },
  {
    title: "Perps: long or short, with leverage",
    text: "Go long if you think the price will rise, short if you think it will fall. Leverage multiplies your amount: at 10x, a 10% move against you loses all of it, and the position is liquidated.",
    visual: PaperLeverageVisual,
  },
  {
    title: "Stops and take profits",
    text: "Set a stop loss and take profits when you open a position, or later. They trigger at the real price even when the app is closed. Fees and funding are charged as on Hyperliquid.",
    visual: PaperExitsVisual,
  },
];

/**
 * The Paper trading guide: opens the first time someone comes to Paper trading, after the app's own intro if that is still to be seen, and again from "How it works".
 */
export function PaperGuide({ open, setOpen }: { open: boolean; setOpen: (open: boolean) => void }) {
  useEffect(() => {
    const maybe = () => {
      if (introSeen(WELCOME_KEY) && !introSeen(KEY)) setOpen(true);
    };
    maybe();
    window.addEventListener(WELCOME_CLOSED_EVENT, maybe);
    return () => window.removeEventListener(WELCOME_CLOSED_EVENT, maybe);
  }, [setOpen]);
  return <IntroDialog open={open} onClose={() => setOpen(false)} steps={STEPS} label="How paper trading works" finish="Start trading" storageKey={KEY} />;
}
