"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { HyperliquidIcon, JupiterIcon, PhoenixIcon, StrikeIcon } from "@/components/BrandIcons";
import { usePerpProvider } from "@/components/perps/usePerpProvider";
import type { PerpProvider } from "@/lib/perps/providers.ts";
import { cn } from "@/lib/utils";

const LOGOS: { id: PerpProvider; Logo: typeof JupiterIcon }[] = [
  { id: "jupiter", Logo: JupiterIcon },
  { id: "hyperliquid", Logo: HyperliquidIcon },
  { id: "phoenix", Logo: PhoenixIcon },
  { id: "strike", Logo: StrikeIcon },
];

/** How long each provider's mark stays (ms). */
const HOLD_MS = 2800;

/**
 * The Perps mark. Until the person picks a provider, Jupiter's, Hyperliquid's and Strike Finance's take turns, so it says perps live in more than one place. Once they have
 * picked one, it is that provider's mark, and it changes into another's when they switch: one fades and shrinks away as the next fades and grows in, so it morphs rather
 * than jumps. Still for someone who asks for reduced motion.
 */
export function PerpsLogo({ className }: { className?: string }) {
  const { provider, chosen } = usePerpProvider();
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (chosen || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => setTurn((n) => (n + 1) % LOGOS.length), HOLD_MS);
    return () => clearInterval(id);
  }, [chosen]);
  const shown = chosen ? LOGOS.findIndex((l) => l.id === provider) : turn;
  return (
    <span className={cn("relative inline-block shrink-0", className)} aria-hidden>
      {LOGOS.map(({ Logo }, i) => (
        <Logo
          key={i}
          className={cn("absolute inset-0 size-full transition-[opacity,transform,filter] duration-700 ease-out motion-reduce:transition-none", i === shown ? "scale-100 opacity-100 blur-0" : "scale-50 opacity-0 blur-[2px]")}
        />
      ))}
    </span>
  );
}

/** The Perps mark in the sidebar: muted (grey and dim) except while the person is on the Perps screen. */
export function PerpsNavLogo({ className }: { className?: string }) {
  const here = usePathname() === "/perps";
  return <PerpsLogo className={cn("transition-[filter,opacity] duration-300", !here && "opacity-60 grayscale", className)} />;
}
