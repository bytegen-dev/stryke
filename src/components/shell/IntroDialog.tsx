"use client";

import { useScrollLock } from "@/components/useScrollLock";
import { ArrowLeft, ArrowRight, Pause, Play } from "lucide-react";
import type { IconComponent } from "@/components/kit/kit";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useTranslations } from "next-intl";
import { type ComponentType, type CSSProperties, useCallback, useEffect, useState } from "react";
import { StepText, Welcome } from "@/components/shell/IntroVisuals";
import { cn } from "@/lib/utils";

/** One step of an intro: its words, and the diagram that builds itself beside them (none on the welcome). */
export type IntroStep = { title: string; text: string; visual?: ComponentType; /** A link after the words, opened in a new tab. */ link?: { label: string; href: string }; /** On the welcome: the icon of what the intro is about, in place of the app's mark. */ icon?: IconComponent };

/** How long each step stays before the next, while it plays by itself. */
const STEP_MS = 7000;

/** Whether an intro has been seen, kept on this device under its key. */
export function introSeen(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return true; // storage blocked: never push it on the person
  }
}

/** Marks on an address that mean the person came to do one thing ("Create a CoTrader", "Add a wallet"), so no intro is put in front of it. */
const ASKED = ["create", "add", "copy", "setup"];
export function cameToDoSomething(): boolean {
  const params = new URLSearchParams(window.location.search);
  return ASKED.some((p) => params.has(p));
}

let lastOpened = 0;

/**
 * Opens an intro by itself, unless it would be in the way: not over another dialog, not beside another intro that has just opened, and not when the person came
 * to do something. One that is held back stays unseen, so it shows on a later visit. Returns what cancels it, for an effect's cleanup.
 */
export function autoOpenIntro(open: () => void): () => void {
  if (cameToDoSomething()) return () => {};
  // A moment later: a dialog that is closing right now (the welcome) has then let go of the screen.
  const id = setTimeout(() => {
    if (Date.now() - lastOpened < 500 || document.querySelector('[role="dialog"][data-state="open"]')) return;
    lastOpened = Date.now();
    open();
  }, 0);
  return () => clearTimeout(id);
}

/**
 * An intro in the shape of masumi-saas's onboarding: a welcome, then each idea as a diagram that builds itself beside the words, with dots, Skip, Back and Next
 * underneath. It moves on by itself every few seconds until the last step (not for someone who asks for reduced motion), and the button at the top left pauses it.
 * However it closes (Skip, the last button, Escape, a click outside) it is remembered as seen under `storageKey`. It fades and rises in and out.
 */
export function IntroDialog({ open, onClose, steps, label, finish, storageKey, onFinish, lastSkip }: { open: boolean; onClose: () => void; steps: IntroStep[]; /** The dialog's name for screen readers. */ label: string; /** The last button's words. */ finish: string; storageKey: string; /** Done by the last button before the intro closes. */ onFinish?: () => void; /** On the last step, Skip says this instead and does this (the other way out of the intro). */ lastSkip?: { label: string; onClick: () => void } }) {
  const t = useTranslations("intro");
  useScrollLock(open);
  const [step, setStep] = useState(0);
  const last = step === steps.length - 1;
  const Visual = steps[step].visual;
  const [playing, setPlaying] = useState(true);
  /** Moving on by itself: playing, and not yet at the end. */
  const running = playing && !last;

  // Each time it opens it starts at the welcome, playing unless reduced motion is asked for.
  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => {
      setStep(0);
      setPlaying(!window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    }, 0);
    return () => clearTimeout(id);
  }, [open]);

  // While it plays, the next step comes after a while; going to a step by hand starts the wait again.
  useEffect(() => {
    if (!open || !running) return;
    const id = setTimeout(() => setStep((s) => Math.min(s + 1, steps.length - 1)), STEP_MS);
    return () => clearTimeout(id);
  }, [open, running, step, steps.length]);

  // The height of what the step shows, so the box can ease to it instead of jumping (on a phone; on a wide screen the box keeps one size).
  const [height, setHeight] = useState<number | null>(null);
  // Watched from the moment it is on the page (the dialog's contents mount after its own effects run).
  const inner = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const ro = new ResizeObserver(() => setHeight(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  function togglePlay() {
    if (running) return setPlaying(false);
    if (last) setStep(0);
    setPlaying(true);
  }

  const go = (next: number) => next >= 0 && next < steps.length && setStep(next);

  function close() {
    try {
      localStorage.setItem(storageKey, "1");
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
          className="cut-dialog fixed top-[calc(50%+(env(safe-area-inset-top)-env(safe-area-inset-bottom))/2)] left-1/2 z-[81] flex max-h-[calc(100dvh-1.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] w-[min(60rem,calc(100vw-1.5rem))] -translate-x-1/2 -translate-y-1/2 flex-col border border-border bg-card p-0 outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=open]:duration-300 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=closed]:duration-150"
        >
          <DialogPrimitive.Title className="sr-only">{label}</DialogPrimitive.Title>
          <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden [clip-path:polygon(0_0,calc(100%-var(--cut))_0,100%_var(--cut),100%_100%,var(--cut)_100%,0_calc(100%-var(--cut)))] md:min-h-[32rem]">
            {/* A faint hatch, like the page's own backdrop, fading toward the edges. */}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 opacity-70 [background-image:repeating-linear-gradient(135deg,var(--hatch)_0_1px,transparent_1px_18.4px)] [mask-image:radial-gradient(ellipse_80%_75%_at_50%_45%,transparent_30%,#000_95%)]"
            />
            <button
              type="button"
              onClick={togglePlay}
              aria-label={running ? t("pause") : t("play")}
              className="absolute top-3 left-3 z-20 grid size-8 place-items-center border border-border bg-card/80 text-muted-foreground backdrop-blur-sm transition-colors hover:border-primary/50 hover:text-foreground"
            >
              {running ? <Pause className="size-3.5" aria-hidden /> : <Play className="size-3.5" aria-hidden />}
            </button>
            <div
              style={height === null ? undefined : ({ "--step-h": `${height}px` } as CSSProperties)}
              className={cn(
                "relative z-10 min-h-0 shrink overflow-x-hidden overflow-y-auto [scrollbar-width:none] transition-[height] duration-300 ease-out motion-reduce:transition-none md:flex md:h-auto md:flex-1 md:overflow-hidden [&::-webkit-scrollbar]:hidden",
                height !== null && "h-[var(--step-h)]",
              )}
            >
              <div ref={inner} className="flex flex-col md:flex-1 md:flex-row">
              {Visual && (
                <div key={`visual-${step}`} className="flex min-h-64 shrink-0 border-b border-border bg-secondary/70 md:h-auto md:min-h-[20rem] md:w-[42%] md:shrink md:border-r md:border-b-0">
                  <Visual />
                </div>
              )}
              <div key={`text-${step}`} className={cn("flex flex-1 flex-col items-center justify-center p-6 text-center md:p-10", !Visual && "pt-12 pb-8")}>
                {step === 0 ? <Welcome title={steps[0].title} text={steps[0].text} icon={steps[0].icon} link={steps[0].link} /> : <StepText title={steps[step].title} text={steps[step].text} link={steps[step].link} />}
              </div>
              </div>
            </div>

            <div className="relative z-10 shrink-0 border-t border-border/60 bg-card/80 px-6 pt-4 pb-6 backdrop-blur-sm md:px-10 md:pt-5 md:pb-7">
              <div className="flex flex-col gap-8 md:gap-9">
                <div className="flex items-center justify-center gap-1.5" role="tablist" aria-label={t("steps")}>
                  {steps.map((s, i) => (
                    <button key={s.title} type="button" role="tab" aria-selected={i === step} aria-label={t("step", { n: i + 1 })} onClick={() => go(i)} className={cn("relative h-1.5 overflow-hidden transition-[width,background-color]! duration-300! ease-out!", i === step ? (running ? "w-6 bg-primary/25" : "w-6 bg-primary") : "w-3 bg-muted-foreground/30 hover:bg-muted-foreground/60")}>
                      {/* While it plays, the current dot fills up until the next step. */}
                      {i === step && running && <span key={step} className="intro-progress absolute inset-y-0 left-0 bg-primary" style={{ animationDuration: `${STEP_MS}ms` }} />}
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-3">
                  <button type="button" onClick={last && lastSkip ? () => { lastSkip.onClick(); close(); } : close} className="text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground">
                    {last && lastSkip ? lastSkip.label : t("skip")}
                  </button>
                  <div className="flex items-center gap-4">
                    {step > 0 && (
                      // On a phone, between the first and last steps, Back is only its arrow, like Next beside it.
                      <button type="button" onClick={() => go(step - 1)} aria-label={t("back")} className="group inline-flex h-11 items-center text-sm font-bold underline underline-offset-4 hover:text-primary">
                        <ArrowLeft className="size-4 transition-transform duration-200 ease-out group-hover:-translate-x-1 group-focus-visible:-translate-x-1" aria-hidden />
                        <span className={cn("grid transition-[grid-template-columns,opacity] duration-300 ease-out", last ? "grid-cols-[1fr] opacity-100" : "grid-cols-[0fr] opacity-0 md:grid-cols-[1fr] md:opacity-100")}>
                          <span aria-hidden className={cn("overflow-hidden whitespace-nowrap transition-[padding] duration-300 ease-out", last ? "pl-2" : "pl-0 md:pl-2")}>{t("back")}</span>
                        </span>
                      </button>
                    )}
                    {/* One button that changes shape: "Next" on the welcome, only the arrow in between on a phone (where Back needs the room), the last button's words at the end. */}
                    <button
                      type="button"
                      onClick={last ? () => { onFinish?.(); close(); } : () => go(step + 1)}
                      className={cn(
                        "group cut-btn cut-btn-solid inline-flex h-11 items-center text-sm font-bold transition-[padding,background-color,color,scale]! duration-300! ease-out!",
                        step === 0 || last ? "px-7" : "px-3.5 md:px-7", // in between on a phone: the 16px arrow with 14px each side, 44 by 44
                      )}
                    >
                      <span className={cn("grid transition-[grid-template-columns,opacity] duration-300 ease-out", step === 0 || last ? "grid-cols-[1fr] opacity-100" : "grid-cols-[0fr] opacity-0 md:grid-cols-[1fr] md:opacity-100")}>
                        {/* The space before the arrow goes with the label: padding is not clipped away, so a folded label must drop it for the button to be square. */}
                        <span className={cn("overflow-hidden whitespace-nowrap transition-[padding] duration-300 ease-out", !last && (step === 0 ? "pr-2" : "pr-0 md:pr-2"))}>{last ? finish : t("next")}</span>
                      </span>
                      <span aria-hidden className={cn("grid transition-[grid-template-columns,opacity] duration-300 ease-out", last ? "grid-cols-[0fr] opacity-0" : "grid-cols-[1fr] opacity-100")}>
                        {/* Clipped only while it folds away, so the hover nudge is never cut off. */}
                        <span className={cn("min-w-0", last && "overflow-hidden")}>
                          <ArrowRight className="size-4 transition-transform duration-200 ease-out group-hover:translate-x-1 group-focus-visible:translate-x-1" />
                        </span>
                      </span>
                    </button>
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
