"use client";

import { BellRing, Eye, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { CadetPicture } from "@/components/AgentLogo";
import { addCadet } from "@/components/CadetBanner";
import { IntroDialog, type IntroStep, autoOpenIntro, introSeen } from "@/components/shell/IntroDialog";
import { AgentWalletVisual, JournalVisual, PerpsCoTraderVisual, reveal, usePhase } from "@/components/shell/IntroVisuals";
import { WELCOME_CLOSED_EVENT, WELCOME_KEY } from "@/components/shell/WelcomeDialog";
import { cn } from "@/lib/utils";
import type { IconComponent } from "@/components/kit/kit";

/** Where the CoTrader intro is remembered as seen on this device. */
export const CADET_INTRO_KEY = "replay:cadet-intro";

const Portrait = ({ size }: { size: number }) => <CadetPicture home={2} live size={size} fill={false} className="corners corners-on" />;

/** A CoTrader is a watcher with a name: Cadet, with the three things every CoTrader does appearing beside it. */
function WatchVisual() {
  const t = useTranslations("cadetIntro");
  const p = usePhase([300, 800, 1300, 1800]);
  const rows: { icon: IconComponent; text: string }[] = [
    { icon: Eye, text: t("c1") },
    { icon: BellRing, text: t("c2") },
    { icon: ShieldCheck, text: t("c3") },
  ];
  return (
    <div className="flex w-full flex-col items-center justify-center gap-5 p-6">
      <div className={reveal(p >= 1)}>
        <Portrait size={96} />
      </div>
      <ul className="flex w-full max-w-[260px] flex-col gap-2.5">
        {rows.map((r, i) => (
          <li key={r.text} className={cn("flex items-center gap-3 border border-border bg-card px-3 py-2.5", reveal(p >= i + 2))}>
            <r.icon className="size-4 shrink-0 text-primary" strokeWidth={1.75} aria-hidden />
            <span className="text-xs font-bold leading-snug">{r.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A CoTrader explains as it goes: a question and Cadet's plain answer building up as a short chat. */
function ExplainVisual() {
  const t = useTranslations("cadetIntro");
  const p = usePhase([300, 1100, 1900]);
  return (
    <div className="flex w-full flex-col justify-center gap-3 p-6">
      <p className={cn("ml-auto max-w-[80%] border border-border bg-card px-3 py-2 text-xs leading-relaxed", reveal(p >= 1))}>{t("q")}</p>
      <div className={cn("flex max-w-[92%] items-start gap-2.5", reveal(p >= 2))}>
        <Portrait size={32} />
        <p className="border border-primary/40 bg-primary/10 px-3 py-2 text-xs leading-relaxed">{t("a")}</p>
      </div>
      <p className={cn("max-w-[92%] pl-[42px] text-[11px] leading-relaxed text-muted-foreground", reveal(p >= 3))}>{t("aNote")}</p>
    </div>
  );
}

/** The last step: Cadet by itself, its pictures taking turns. */
function MeetVisual() {
  const p = usePhase([200]);
  return (
    <div className={cn("flex w-full items-center justify-center p-6", reveal(p >= 1))}>
      <div className="corners corners-on relative size-44 sm:size-52">
        <CadetPicture home={2} live size={208} fill className="border-0" />
      </div>
    </div>
  );
}

/**
 * The first time a new account opens the CoTraders page with none yet: what a CoTrader is, with Cadet as the example, and at the end the choice between getting started with
 * Cadet and making their own. It waits for the app's first-run welcome so two intros never open at once. However it ends, it is not shown again on this device.
 */
export function CadetIntro({ open, onOpen, onClose, onMakeOwn, onAdded }: { open: boolean; onOpen: () => void; onClose: () => void; onMakeOwn: () => void; onAdded: () => void }) {
  const t = useTranslations("cadetIntro");
  useEffect(() => {
    if (introSeen(CADET_INTRO_KEY)) return;
    let cancel = () => {};
    const maybe = () => {
      cancel = autoOpenIntro(onOpen);
    };
    if (introSeen(WELCOME_KEY)) maybe();
    else window.addEventListener(WELCOME_CLOSED_EVENT, maybe, { once: true });
    return () => {
      cancel();
      window.removeEventListener(WELCOME_CLOSED_EVENT, maybe);
    };
  }, [onOpen]);
  const steps: IntroStep[] = [
    { title: t("w0Title"), text: t("w0Text") },
    { title: t("w1Title"), text: t("w1Text"), visual: WatchVisual },
    { title: t("w2Title"), text: t("w2Text"), visual: ExplainVisual },
    { title: t("w3Title"), text: t("w3Text"), visual: PerpsCoTraderVisual },
    { title: t("w4Title"), text: t("w4Text"), visual: AgentWalletVisual },
    { title: t("w5Title"), text: t("w5Text"), visual: JournalVisual },
    { title: t("w6Title"), text: t("w6Text"), visual: MeetVisual },
  ];
  return (
    <IntroDialog
      open={open}
      onClose={onClose}
      steps={steps}
      label={t("label")}
      finish={t("finish")}
      storageKey={CADET_INTRO_KEY}
      onFinish={() => void addCadet().then((ok) => ok && onAdded())}
      lastSkip={{ label: t("own"), onClick: onMakeOwn }}
    />
  );
}
