"use client";

import { BellRing, Check, ChevronDown, ChevronRight, Info } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { HyperliquidIcon, JupiterIcon, StrikeIcon } from "@/components/BrandIcons";
import { Hint } from "@/components/Hint";
import { Modal } from "@/components/kit/Modal";
import { PerpsWalletPicker } from "@/components/perps/PerpsWalletPicker";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** The providers perps can be traded on. Only Hyperliquid works for now; the others are shown dimmed. */
const PROVIDERS = [
  { id: "hyperliquid", name: "Hyperliquid", icon: HyperliquidIcon, soon: false },
  { id: "jupiter", name: "Jupiter", icon: JupiterIcon, soon: true },
  { id: "strike", name: "Strike", icon: StrikeIcon, soon: true },
] as const;

/** Perps settings: which provider trades are placed on by default. */
export function PerpsSettingsDialog({ open, onClose, wallet, wallets, onChooseWallet, rulesOn, onOpenRules }: { open: boolean; onClose: () => void; /** The EVM wallet trades are placed with, the ones to choose from and what to do on choosing one. */ wallet?: string | null; wallets?: string[]; onChooseWallet?: (wallet: string) => void; /** Whether the live perps rules (alerts) are on, and what opens them. */ rulesOn?: boolean; onOpenRules?: () => void }) {
  const t = useTranslations("perps");
  const cm = useTranslations("nav");
  const [provider, setProvider] = useState<(typeof PROVIDERS)[number]["id"]>("hyperliquid");
  const [picking, setPicking] = useState(false);
  const current = PROVIDERS.find((p) => p.id === provider) ?? PROVIDERS[0];
  return (
    <Modal open={open} onClose={onClose} title={t("settingsTitle")} className="gap-4 sm:max-w-md">
      <div className="border border-border">
        <div className="flex items-center justify-between gap-4 border-b border-border/60 px-4 py-4 last:border-b-0">
          <span className="flex items-center gap-2 text-sm font-bold">
            {t("settingsProvider")}
            <Hint skipFocus text={t("settingsProviderText")} className="inline-flex items-center text-muted-foreground no-underline hover:text-foreground">
              <Info className="size-4" aria-label={t("settingsProviderText")} />
            </Hint>
          </span>
          <Popover open={picking} onOpenChange={setPicking}>
            <PopoverTrigger asChild>
              <button type="button" aria-label={t("settingsProvider")} className="flex h-10 w-44 items-center justify-between gap-2 border border-input bg-background/60 px-3 text-sm font-bold transition-colors hover:border-primary/50">
                <span className="flex items-center gap-2"><current.icon className="size-4" /> {current.name}</span>
                <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-52 gap-0 rounded-none border border-border bg-card p-1 shadow-none ring-0">
              {PROVIDERS.map((p) => (
                <button key={p.id} type="button" disabled={p.soon} onClick={() => { setProvider(p.id); setPicking(false); }} className="flex h-10 w-full items-center justify-between gap-2 px-2.5 text-left text-sm font-bold transition-colors hover:bg-secondary disabled:pointer-events-none disabled:opacity-50">
                  <span className="flex items-center gap-2"><p.icon className="size-4" /> {p.name}</span>
                  {p.soon ? <span className="text-xs font-normal text-muted-foreground">{cm("comingSoon")}</span> : p.id === provider && <Check className="size-4 text-primary" aria-hidden />}
                </button>
              ))}
            </PopoverContent>
          </Popover>
        </div>
        {wallet && wallets && onChooseWallet && (
          <div className="flex items-center justify-between gap-4 border-b border-border/60 px-4 py-4 last:border-b-0">
            <span className="text-sm font-bold">{t("settingsWallet")}</span>
            <PerpsWalletPicker wallet={wallet} wallets={wallets} onChoose={onChooseWallet} label={t("liveWallet")} note={t("liveWalletNote")} className="min-w-0 bg-background/60" />
          </div>
        )}
        {onOpenRules && (
          <div className="flex items-center justify-between gap-4 border-b border-border/60 px-4 py-4 last:border-b-0">
            <span className="text-sm font-bold">{t("rules")}</span>
            <button type="button" onClick={onOpenRules} className="flex h-10 w-44 items-center justify-between gap-2 border border-input bg-background/60 px-3 text-sm font-bold transition-colors hover:border-primary/50">
              <span className="flex min-w-0 items-center gap-2"><BellRing className={cn("size-4 shrink-0", rulesOn && "text-primary")} aria-hidden /> <span className="truncate">{rulesOn ? t("rulesOn") : t("rulesOff")}</span></span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
