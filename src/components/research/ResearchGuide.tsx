"use client";

import { Gauge } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { IntroDialog, type IntroStep, autoOpenIntro, introSeen } from "@/components/shell/IntroDialog";
import { ResearchExecutionVisual, ResearchFundingVisual, ResearchPremiumVisual } from "@/components/shell/IntroVisuals";
import { WELCOME_CLOSED_EVENT, WELCOME_KEY } from "@/components/shell/WelcomeDialog";

const KEY = "stryke:research-guided";

/** What each step shows beside its words; the words are in the language files (`intro`). */
const PARTS: Pick<IntroStep, "icon" | "visual">[] = [{ icon: Gauge }, { visual: ResearchExecutionVisual }, { visual: ResearchFundingVisual }, { visual: ResearchPremiumVisual }];

/** The steps' numbers in the language files. */
const KEYS = [0, 1, 2, 4];

/** The Research guide: opens the first time someone comes to Research, after the app's own intro if that is still to be seen, and again from "How it works". Skip closes it at any step. */
export function ResearchGuide({ open, setOpen }: { open: boolean; setOpen: (open: boolean) => void }) {
  const t = useTranslations("intro");
  const steps: IntroStep[] = PARTS.map((part, i) => ({ ...part, title: t(`r${KEYS[i]}Title`), text: t(`r${KEYS[i]}Text`) }));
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
  return <IntroDialog open={open} onClose={() => setOpen(false)} steps={steps} label={t("rLabel")} finish={t("rFinish")} storageKey={KEY} />;
}
