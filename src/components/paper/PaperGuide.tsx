"use client";

import { FlaskConical } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { ProviderChoice } from "@/components/perps/ProviderChoice";
import { IntroDialog, type IntroStep, autoOpenIntro, introSeen } from "@/components/shell/IntroDialog";
import { PaperExitsVisual, PaperLeverageVisual, PaperMoneyVisual, PaperSpotVisual } from "@/components/shell/IntroVisuals";
import { WELCOME_CLOSED_EVENT, WELCOME_KEY } from "@/components/shell/WelcomeDialog";

const KEY = "replay:paper-guided";

/** What each step shows beside its words; the words are in the language files (`intro`). */
const PARTS: Pick<IntroStep, "icon" | "visual">[] = [
  {
    icon: FlaskConical,
  },
  {
    visual: PaperMoneyVisual,
  },
  {
    visual: PaperSpotVisual,
  },
  {
    visual: PaperLeverageVisual,
  },
  {
    visual: PaperExitsVisual,
  },
  {
    visual: ProviderChoice,
  },
];

/**
 * The Demo guide: opens the first time someone comes to the Demo screen, after the app's own intro if that is still to be seen, and again from "How it works".
 */
export function PaperGuide({ open, setOpen }: { open: boolean; setOpen: (open: boolean) => void }) {
  const t = useTranslations("intro");
  const steps: IntroStep[] = PARTS.map((part, i) => ({ ...part, title: t(`d${i}Title`), text: t(`d${i}Text`) }));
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
  return <IntroDialog open={open} onClose={() => setOpen(false)} steps={steps} label={t("dLabel")} finish={t("startTrading")} storageKey={KEY} />;
}
