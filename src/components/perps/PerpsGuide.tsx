"use client";

import { PerpsLogo } from "@/components/perps/PerpsLogo";
import { PerpsFundVisual, PerpsSignVisual } from "@/components/perps/PerpsGuideVisuals";
import { ProviderChoice } from "@/components/perps/ProviderChoice";
import { usePerpProvider } from "@/components/perps/usePerpProvider";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { IntroDialog, type IntroStep, autoOpenIntro, introSeen } from "@/components/shell/IntroDialog";
import { PaperLeverageVisual, PerpsCoTraderVisual } from "@/components/shell/IntroVisuals";
import { WELCOME_CLOSED_EVENT, WELCOME_KEY } from "@/components/shell/WelcomeDialog";

const KEY = "stryke:perps-guided";

/** What each step shows beside its words; the words are in the language files (`intro`). */
const PARTS: Pick<IntroStep, "icon" | "visual">[] = [
  {
    icon: PerpsLogo,
  },
  {
    visual: ProviderChoice,
  },
  {
    visual: PerpsFundVisual,
  },
  {
    visual: PerpsSignVisual,
  },
  {
    visual: PaperLeverageVisual,
  },
  {
    visual: PerpsCoTraderVisual,
  },
];

/** The Perps guide: opens the first time someone comes to Perps, after the app's own intro if that is still to be seen, and again from "How it works". */
export function PerpsGuide({ open, setOpen }: { open: boolean; setOpen: (open: boolean) => void }) {
  const t = useTranslations("intro");
  const { provider } = usePerpProvider();
  // Funding and signing differ from one provider to another, so those two steps speak only of the one picked on the step before them.
  const WORDS = ["p0", "pChoose", `pFund_${provider}`, `pSign_${provider}`, "p3", "p4"] as const;
  const steps: IntroStep[] = PARTS.map((part, i) => ({ ...part, title: t(`${WORDS[i]}Title`), text: t(`${WORDS[i]}Text`) }));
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
