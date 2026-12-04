"use client";

import { HyperliquidIcon } from "@/components/BrandIcons";
import { useEffect } from "react";
import { IntroDialog, type IntroStep, introSeen } from "@/components/shell/IntroDialog";
import { PaperLeverageVisual, PerpsCoTraderVisual, PerpsDepositVisual, PerpsKeyVisual } from "@/components/shell/IntroVisuals";
import { WELCOME_CLOSED_EVENT, WELCOME_KEY } from "@/components/shell/WelcomeDialog";

const KEY = "stryke:perps-guided";

const STEPS: IntroStep[] = [
  {
    title: "Perps",
    text: "Go long or short with leverage on Hyperliquid, with real money from your own wallet. To practice first, use Perps under Paper trading.",
    icon: HyperliquidIcon,
  },
  {
    title: "Deposit USDC",
    text: "Send USDC on Arbitrum from your wallet to Hyperliquid. It lands in your Hyperliquid account in about a minute. Deposits under 5 USDC are lost, so the app won't send them.",
    visual: PerpsDepositVisual,
  },
  {
    title: "Turn on trading, once",
    text: "Your wallet signs once to approve a trading key for Stryke. Orders then go through without a prompt each time. The key can open and close positions but can never withdraw: only your wallet can.",
    visual: PerpsKeyVisual,
  },
  {
    title: "Leverage can lose all of it",
    text: "Each position has its own margin. At 10x, a 10% move against you loses that margin and the position is liquidated. Set a stop loss when you open it.",
    visual: PaperLeverageVisual,
  },
  {
    title: "Your CoTrader can help",
    text: "Ask your CoTrader about your positions, or for a trade. It fills in the order for you to check, and nothing is placed until you press the button.",
    visual: PerpsCoTraderVisual,
  },
];

/** The Perps guide: opens the first time someone comes to Perps, after the app's own intro if that is still to be seen, and again from "How it works". */
export function PerpsGuide({ open, setOpen }: { open: boolean; setOpen: (open: boolean) => void }) {
  useEffect(() => {
    const maybe = () => {
      if (introSeen(WELCOME_KEY) && !introSeen(KEY)) setOpen(true);
    };
    maybe();
    window.addEventListener(WELCOME_CLOSED_EVENT, maybe);
    return () => window.removeEventListener(WELCOME_CLOSED_EVENT, maybe);
  }, [setOpen]);
  return <IntroDialog open={open} onClose={() => setOpen(false)} steps={STEPS} label="How perps work" finish="Start trading" storageKey={KEY} />;
}
