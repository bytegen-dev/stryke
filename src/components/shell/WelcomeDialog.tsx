"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useEffect, useState } from "react";
import { AlertsVisual, RulesVisual, StepText, WalletVisual, Welcome } from "@/components/shell/IntroVisuals";
import { cn } from "@/lib/utils";

const KEY = "replay:welcomed";

const STEPS = [
  {
    title: "Replay CoTrader™",
    text: "You can't change the past. You can learn from it. Your CoTrader watches your wallet with you and tells you when your own rules say to act.",
  },
  {
    title: "It follows the wallet you trade with",
    text: "Connect your wallet, or watch it by its address. The CoTrader reads your trades, tracks each position, and sets what you put in against what it is worth now.",
  },
  {
    title: "It holds you to your own rules",
    text: "Set a stop, trim levels, a daily target and a daily loss limit. When one is met it tells you, once. It never sells for you.",
  },
  {
    title: "It tells you wherever you are",
    text: "Alerts land in the app and on your phone, even when the app is closed. Soon: Telegram, text commands, and agents that trade inside limits you sign.",
  },
];

const VISUALS = [null, WalletVisual, RulesVisual, AlertsVisual];

/**
 * The first-run intro, in the shape of masumi-saas's onboarding: a welcome, then each idea as a diagram that builds itself beside the words, with dots, Skip, Back and
 * Next underneath. It opens once for a new visitor, and again from the sidebar. It fades and rises in and out.
 */
export function WelcomeDialog({ open, onClose, onAutoOpen }: { open: boolean; onClose: () => void; onAutoOpen: () => void }) {
  const [step, setStep] = useState(0);
  const last = step === STEPS.length - 1;
  const Visual = VISUALS[step];

  useEffect(() => {
    try {
      if (!localStorage.getItem(KEY)) onAutoOpen();
    } catch {
      /* storage blocked: the sidebar still opens it */
    }
  }, [onAutoOpen]);

  // Each time it opens it starts at the welcome.
  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => setStep(0), 0);
    return () => clearTimeout(id);
  }, [open]);

  const go = (next: number) => next >= 0 && next < STEPS.length && setStep(next);

  // However it closes (Skip, Get started, Escape, a click outside) it is remembered as seen.
  function close() {
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      /* not remembered */
    }
    onClose();
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(o) => !o && close()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[80] bg-background/80 backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        {/* The box draws its own corners and edge (cut-dialog), so nothing on it may scroll or clip: what scrolls is inside, clipped to the same corners. */}
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") go(step + 1);
            if (e.key === "ArrowLeft") go(step - 1);
          }}
          className="cut-dialog fixed top-1/2 left-1/2 z-[81] flex max-h-[calc(100dvh-1.5rem)] w-[min(60rem,calc(100vw-1.5rem))] -translate-x-1/2 -translate-y-1/2 flex-col border border-border bg-card p-0 outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=open]:duration-300 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=closed]:duration-150"
        >
          <DialogPrimitive.Title className="sr-only">Welcome to Replay CoTrader</DialogPrimitive.Title>
          <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden [clip-path:polygon(0_0,calc(100%-var(--cut))_0,100%_var(--cut),100%_100%,var(--cut)_100%,0_calc(100%-var(--cut)))] md:min-h-[32rem]">
            {/* A faint hatch, like the page's own backdrop, fading toward the edges. */}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 opacity-70 [background-image:repeating-linear-gradient(135deg,var(--hatch)_0_1px,transparent_1px_18.4px)] [mask-image:radial-gradient(ellipse_80%_75%_at_50%_45%,transparent_30%,#000_95%)]"
            />
            <div className="relative z-10 flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto [scrollbar-width:none] md:flex-row md:overflow-hidden [&::-webkit-scrollbar]:hidden">
              {Visual && (
                <div key={`visual-${step}`} className="flex h-64 shrink-0 border-b border-border bg-secondary/70 md:h-auto md:min-h-[20rem] md:w-[42%] md:shrink md:border-r md:border-b-0">
                  <Visual />
                </div>
              )}
              <div key={`text-${step}`} className="flex flex-1 flex-col items-center justify-center p-6 text-center md:p-10">
                {step === 0 ? <Welcome title={STEPS[0].title} text={STEPS[0].text} /> : <StepText title={STEPS[step].title} text={STEPS[step].text} />}
              </div>
            </div>

            <div className="relative z-10 shrink-0 border-t border-border/60 bg-card/80 px-6 pt-4 pb-6 backdrop-blur-sm md:px-10 md:pt-5 md:pb-7">
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-center gap-1.5" role="tablist" aria-label="Steps">
                  {STEPS.map((s, i) => (
                    <button key={s.title} type="button" role="tab" aria-selected={i === step} aria-label={`Step ${i + 1}`} onClick={() => go(i)} className={cn("h-1.5 transition-all duration-300", i === step ? "w-6 bg-primary" : "w-3 bg-muted-foreground/30 hover:bg-muted-foreground/60")} />
                  ))}
                </div>
                <div className="flex items-center justify-between gap-3">
                  <button type="button" onClick={close} className="text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground">
                    Skip
                  </button>
                  <div className="flex items-center gap-4">
                    {step > 0 && (
                      <button type="button" onClick={() => go(step - 1)} className="group inline-flex items-center gap-2 text-sm font-bold underline underline-offset-4 hover:text-primary">
                        <ArrowLeft className="size-4 transition-transform duration-200 ease-out group-hover:-translate-x-1 group-focus-visible:-translate-x-1" aria-hidden /> Back
                      </button>
                    )}
                    {last ? (
                      <button type="button" onClick={close} className="cut-btn cut-btn-solid inline-flex h-11 items-center px-7 text-sm font-bold">
                        Get started
                      </button>
                    ) : (
                      <button type="button" onClick={() => go(step + 1)} className="group cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-7 text-sm font-bold">
                        Next <ArrowRight className="size-4 transition-transform duration-200 ease-out group-hover:translate-x-1 group-focus-visible:translate-x-1" aria-hidden />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
