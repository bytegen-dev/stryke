/* eslint-disable @next/next/no-img-element -- the picture is a small data URL the person chose, so there is nothing to optimise */
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { cn } from "@/lib/utils";

/** The CoTrader's picture: a generated avatar drawn from its seed (the same blocky style as a wallet's), or the image the person uploaded. */
export function AgentLogo({ logo, size = 32, fill = false, className }: { logo?: string; size?: number; /** Takes the size of the box around it instead of `size`. */ fill?: boolean; className?: string }) {
  if (logo?.startsWith("data:image/")) return <img src={logo} alt="" aria-hidden width={size} height={size} style={fill ? undefined : { width: size, height: size }} className={cn("shrink-0 border border-border bg-background object-cover", fill && "size-full", className)} />;
  return <WalletAvatar address={logo?.startsWith("seed:") ? logo.slice(5) : "cotrader"} size={size} className={cn(fill && "size-full", className)} />;
}
