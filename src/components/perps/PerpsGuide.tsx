"use client";

import { PerpsLogo } from "@/components/perps/PerpsLogo";
import { ProviderChoice } from "@/components/perps/ProviderChoice";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { IntroDialog, type IntroStep, autoOpenIntro, introSeen } from "@/components/shell/IntroDialog";
import { PaperLeverageVisual, PerpsCoTraderVisual, PerpsDepositVisual, PerpsKeyVisual } from "@/components/shell/IntroVisuals";
import { WELCOME_CLOSED_EVENT, WELCOME_KEY } from "@/components/shell/WelcomeDialog";

const KEY = "stryke:perps-guided";

/** What each step shows beside its words; the words are in the language files (`intro`). */
const PARTS: Pick<IntroStep, "icon" | "visual">[] = [
  {
    icon: PerpsLogo,
  },
  {
    visual: PerpsDepositVisual,
  },
  {
    visual: PerpsKeyVisual,
  },
  {
    visual: PaperLeverageVisual,
  },
  {
    visual: PerpsCoTraderVisual,
  },
  {
    visual: ProviderChoice,
  },
];

/** The Perps guide: opens the first time someone comes to Perps, after the app's own intro if that is still to be seen, and again from "How it works". */
export function PerpsGuide({ open, setOpen }: { open: boolean; setOpen: (open: boolean) => void }) {
  const t = useTranslations("intro");
  const steps: IntroStep[] = PARTS.map((part, i) => ({ ...part, title: t(`p${i}Title`), text: t(`p${i}Text`) }));
  useEffect(() => {
    let cancel = () => {};
    const maybe = () => {
      if (introSeen(WELCOME_KEY) && !introSeen(KEY)) cancel = autoOpenIntro(() => setOpen(true));
    };
    maybe();
    window.addEventListener(WELCOME_CLOSED_EVENT, maybe);
    return () => {
      cancel();
      window.removeEventListener(WELCOME_CLOSED_EVENT, maybe);
    };
  }, [setOpen]);
  return <IntroDialog open={open} onClose={() => setOpen(false)} steps={steps} label={t("pLabel")} finish={t("startTrading")} storageKey={KEY} />;
}
