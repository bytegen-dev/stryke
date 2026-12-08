"use client";

import { HyperliquidIcon, JupiterIcon, PhoenixIcon, StrikeIcon } from "@/components/BrandIcons";
import { Hint } from "@/components/Hint";
import type { IconComponent } from "@/components/kit/kit";
import type { PerpProvider } from "@/lib/perps/providers.ts";
import { venueOf } from "@/lib/perps/venueNames.ts";

export const PROVIDER_ICONS: Record<PerpProvider, IconComponent> = { jupiter: JupiterIcon, hyperliquid: HyperliquidIcon, phoenix: PhoenixIcon, strike: StrikeIcon };
export const PROVIDER_NAMES: Record<PerpProvider, string> = { jupiter: "Jupiter Perps", hyperliquid: "Hyperliquid", phoenix: "Phoenix", strike: "Strike Finance" };

/**
 * The provider a position or trade is on, as its small icon in a plain box (its name in the tooltip). `provider` is given where every row is on one provider (a live account, or
 * Jupiter's copied trades, whose markets carry no prefix); otherwise it is read from the market's name ("jup:BTC", "phx:BTC", else Hyperliquid's).
 */
export function ProviderMark({ market, provider }: { market: string; provider?: PerpProvider }) {
  const id: PerpProvider = provider ?? venueOf(market);
  const Icon = PROVIDER_ICONS[id];
  return (
    <Hint text={PROVIDER_NAMES[id]} oneLine>
      <span className="grid size-6 shrink-0 place-items-center border border-border bg-background">
        <Icon className="size-3.5" />
        <span className="sr-only">{PROVIDER_NAMES[id]}</span>
      </span>
    </Hint>
  );
}
