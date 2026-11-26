/* eslint-disable @next/next/no-img-element -- the picture is a small data URL the person chose, so there is nothing to optimise */
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { cn } from "@/lib/utils";

/** A fresh seed for a generated avatar. */
export const newSeed = () => `seed:${Math.random().toString(36).slice(2, 10)}`;

/** The CoTrader's picture: a generated avatar drawn from its seed (the same blocky style as a wallet's), or the image the person uploaded. */
export function AgentLogo({ logo, size = 32, className }: { logo?: string; size?: number; className?: string }) {
  if (logo?.startsWith("data:image/")) return <img src={logo} alt="" aria-hidden width={size} height={size} style={{ width: size, height: size }} className={cn("shrink-0 border border-border bg-background object-cover", className)} />;
  return <WalletAvatar address={logo?.startsWith("seed:") ? logo.slice(5) : "cotrader"} size={size} className={className} />;
}
