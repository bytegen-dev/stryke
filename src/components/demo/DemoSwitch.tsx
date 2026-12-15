"use client";

import { FlaskConical, Radio } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { askDemo, setDemo, useDemoMode } from "@/components/demo/demoMode";
import { cn } from "@/lib/utils";

/** The mark beside the logo while demo mode is on. Pressing it goes back to live. */
export function DemoTag({ className }: { className?: string }) {
  const t = useTranslations("guest");
  if (!useDemoMode()) return null;
  return (
    <button type="button" onClick={() => askDemo(false)} title={t("switch")} aria-label={`${t("tag")}: ${t("switch")}`} className={cn("shrink-0 border border-primary/60 bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary transition-colors hover:bg-primary hover:text-primary-foreground", className)}>
      {t("tag")}
    </button>
  );
}

/** Turns demo mode on or off, in the account menu. */
export function DemoMenuItem({ onDone }: { onDone: () => void }) {
  const t = useTranslations("guest");
  const on = useDemoMode();
  return (
    <button type="button" onClick={() => { onDone(); askDemo(!on); }} className="nav-link flex h-10 items-center gap-3 border-l-2 border-transparent px-3 text-left text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground">
      {on ? <Radio className="size-4 shrink-0" aria-hidden /> : <FlaskConical className="size-4 shrink-0" aria-hidden />} <span className="truncate">{on ? t("switch") : t("enter")}</span>
    </button>
  );
}

/** A part of a screen that the demo account fills differently. */
export function InDemo({ demo, children }: { demo: React.ReactNode; children: React.ReactNode }) {
  const on = useDemoMode();
  return on === null ? null : on ? demo : children;
}

/** An old /demo link: turns demo mode on and goes to the screen that now holds it. */
export function EnterDemo() {
  const router = useRouter();
  const tab = useSearchParams().get("tab");
  const rest = useSearchParams().toString().replace(/(^|&)tab=[^&]*/, "").replace(/^&/, "");
  useEffect(() => {
    setDemo(true);
    const to = tab === "perps" ? "/perps" : tab === "predict" ? "/predict" : "/dashboard";
    router.replace(rest ? `${to}?${rest}` : to);
  }, [router, tab, rest]);
  return null;
}
