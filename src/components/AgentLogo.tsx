/* eslint-disable @next/next/no-img-element -- the picture is a small data URL the person chose, so there is nothing to optimise */
import { cn } from "@/lib/utils";

/** The CoTrader's picture: the one the person chose, or the standard mark. A plain square, like every other box here. */
export function AgentLogo({ logo, className }: { logo?: string; className?: string }) {
  return <img src={logo || "/cotrader-mark.svg"} alt="" aria-hidden className={cn("shrink-0 bg-secondary object-cover", className)} />;
}
