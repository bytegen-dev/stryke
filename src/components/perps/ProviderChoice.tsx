"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { HyperliquidIcon, JupiterIcon, PhoenixIcon, StrikeIcon } from "@/components/BrandIcons";
import type { IconComponent } from "@/components/kit/kit";
import { usePerpProvider } from "@/components/perps/usePerpProvider";
import { reveal, usePhase } from "@/components/shell/IntroVisuals";
import { DEFAULT_PROVIDER, parseProvider, type PerpProvider } from "@/lib/perps/providers.ts";
import { cn } from "@/lib/utils";

const ICONS: Record<PerpProvider, IconComponent> = { jupiter: JupiterIcon, hyperliquid: HyperliquidIcon, phoenix: PhoenixIcon, strike: StrikeIcon };
const NAMES: Record<PerpProvider, string> = { jupiter: "Jupiter Perps", hyperliquid: "Hyperliquid", phoenix: "Phoenix", strike: "Strike Finance" };
const ORDER: PerpProvider[] = ["jupiter", "hyperliquid", "phoenix", "strike"];

/**
 * Where perps can be traded from, as the last screen of the perps and demo guides: Jupiter on Solana (the default), Hyperliquid, and Strike Finance, which is coming soon. The
 * person picks one with a press; until they do, Jupiter is shown as the choice. Each provider has its own account and balance.
 */
export function ProviderChoice() {
  const t = useTranslations("providers");
  const { provider, chosen, choose } = usePerpProvider();
  const p = usePhase([200, 500, 800]);
  return (
    <div className="flex w-full flex-col justify-center gap-2 px-4 pt-14 pb-5 md:gap-2.5 md:p-6" role="radiogroup" aria-label={t("label")}>
      {ORDER.map((id, i) => {
        const ready = parseProvider(id) !== null;
        const on = ready && provider === id;
        const Icon = ICONS[id];
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={!ready}
            onClick={() => choose(id)}
            className={cn("flex w-full items-center gap-3 border bg-card px-3 py-3 text-left transition-colors", reveal(p >= i + 1), on ? "border-primary/60 bg-primary/10" : "border-border", ready ? "hover:border-primary/50" : "opacity-50")}
          >
            <span className="grid size-10 shrink-0 place-items-center border border-border bg-background"><Icon className="size-5" /></span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-x-2 text-sm font-bold">
                {NAMES[id]}
                {id === DEFAULT_PROVIDER && <span className="border border-primary/40 px-1.5 text-[11px] font-normal text-primary">{t("default")}</span>}
                {!ready && <span className="border border-border px-1.5 text-[11px] font-normal text-muted-foreground">{t("comingSoon")}</span>}
              </span>
              <span className="text-xs leading-snug text-muted-foreground">{t(`${id}Note`)}</span>
            </span>
            {on && <Check className="size-4 shrink-0 text-primary" aria-label={chosen ? t("chosen") : t("default")} />}
          </button>
        );
      })}
    </div>
  );
}
