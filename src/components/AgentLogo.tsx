/* eslint-disable @next/next/no-img-element -- the picture is a small data URL the person chose, so there is nothing to optimise */
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { cn } from "@/lib/utils";

/** The CoTrader's picture: a generated avatar drawn from its seed (the same blocky style as a wallet's), or the image the person uploaded. */
export function AgentLogo({ logo, size = 32, fill = false, className }: { logo?: string; size?: number; /** Takes the size of the box around it instead of `size`. */ fill?: boolean; className?: string }) {
  // The uploaded image is wrapped in a square box that clips it, so a portrait or landscape upload
  // always renders as a square avatar. Tailwind's `img { height: auto }` preflight would otherwise
  // let a non-square image escape its frame.
  if (logo?.startsWith("data:image/"))
    return (
      <span style={fill ? undefined : { width: size, height: size }} className={cn("block shrink-0 overflow-hidden border border-border bg-background", fill && "size-full", className)}>
        <img src={logo} alt="" aria-hidden className="h-full w-full object-cover object-[58%_center]" />
      </span>
    );
  return <WalletAvatar address={logo?.startsWith("seed:") ? logo.slice(5) : "cotrader"} size={size} className={cn(fill && "size-full", className)} />;
}
