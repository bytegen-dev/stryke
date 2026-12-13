"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { PolymarketIcon } from "@/components/BrandIcons";
import { IntroDialog, type IntroStep, autoOpenIntro, introSeen } from "@/components/shell/IntroDialog";
import { PredictExitVisual, PredictPayoutVisual, PredictQuestionVisual } from "@/components/shell/IntroVisuals";
import { WELCOME_CLOSED_EVENT, WELCOME_KEY } from "@/components/shell/WelcomeDialog";

const KEY = "replay:predict-guided";

/** What each step shows beside its words; the words are in the language files (`intro`). */
const PARTS: (Pick<IntroStep, "icon" | "visual"> & { docs?: boolean })[] = [{ icon: PolymarketIcon, docs: true }, { visual: PredictQuestionVisual, docs: true }, { visual: PredictPayoutVisual }, { visual: PredictExitVisual }];

/** Polymarket's own documentation, linked where the guide says whose questions these are. */
const DOCS = "https://docs.polymarket.com";

/** The Predict guide: opens the first time someone comes to Predict, after the app's own intro if that is still to be seen, and again from "How it works". */
export function PredictGuide({ open, setOpen, auto = true }: { open: boolean; setOpen: (open: boolean) => void; /** Whether it may open by itself the first time (the Predict tab is open). */ auto?: boolean }) {
  const t = useTranslations("intro");
  const steps: IntroStep[] = PARTS.map(({ docs, ...part }, i) => ({ ...part, title: t(`pr${i}Title`), text: t(`pr${i}Text`), link: docs ? { label: t("prDocs"), href: DOCS } : undefined }));
  useEffect(() => {
    let cancel = () => {};
    const maybe = () => {
      if (auto && introSeen(WELCOME_KEY) && !introSeen(KEY)) cancel = autoOpenIntro(() => setOpen(true));
    };
    maybe();
    window.addEventListener(WELCOME_CLOSED_EVENT, maybe);
    return () => {
      cancel();
      window.removeEventListener(WELCOME_CLOSED_EVENT, maybe);
    };
  }, [auto, setOpen]);
  return <IntroDialog open={open} onClose={() => setOpen(false)} steps={steps} label={t("prLabel")} finish={t("prFinish")} storageKey={KEY} />;
}
