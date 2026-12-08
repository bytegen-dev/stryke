"use client";

import { BellRing, Check, ChevronDown, ChevronRight, Info, Plus } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { HyperliquidIcon, JupiterIcon, PhoenixIcon, StrikeIcon } from "@/components/BrandIcons";
import { Hint } from "@/components/Hint";
import { Modal } from "@/components/kit/Modal";
import { usePerpProvider } from "@/components/perps/usePerpProvider";
import { PerpRulesDialog } from "@/components/perps/PerpRulesDialog";
import { usePerpAlerts, type PerpScope } from "@/components/perps/perpAlertsStore";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { usePerpsWallet } from "@/lib/perps/wallet.ts";
import { useJupiterWallet } from "@/components/perps/useJupiterWallet";
import { providerReady } from "@/lib/perps/providers.ts";
import { PerpsWalletPicker } from "@/components/perps/PerpsWalletPicker";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** The providers perps can be traded on. Strike Finance is shown dimmed until it is ready. */
const PROVIDERS = [
  { id: "jupiter", name: "Jupiter", icon: JupiterIcon },
  { id: "hyperliquid", name: "Hyperliquid", icon: HyperliquidIcon },
  { id: "phoenix", name: "Phoenix", icon: PhoenixIcon },
  { id: "strike", name: "Strike", icon: StrikeIcon },
].map((p) => ({ ...p, soon: !providerReady(p.id as "jupiter") })) as { id: "jupiter" | "hyperliquid" | "phoenix" | "strike"; name: string; icon: typeof JupiterIcon; soon: boolean }[];

/**
 * Perps settings: the provider trades are placed on and the wallet they are placed with. Nothing changes until Save is pressed; Discard (or closing) leaves everything as it was.
 * Jupiter trades from a Solana wallet, Hyperliquid from an EVM one, so the wallet row follows the provider chosen here.
 */
export function PerpsSettingsDialog({ open, onClose, mode }: { open: boolean; onClose: () => void; /** The live account or the demo one: the rules and the wallet shown are that one's. */ mode: "live" | "demo" }) {
  const t = useTranslations("perps");
  const [ruling, setRuling] = useState<PerpScope | null>(null);
  return (
    <>
      <Modal open={open} onClose={onClose} title={t("settingsTitle")} className="gap-4 sm:max-w-md">
        {open && <SettingsBody mode={mode} onClose={onClose} onRules={(scope) => { onClose(); setRuling(scope); }} />}
      </Modal>
      {ruling && <PerpRulesDialog scope={ruling} open onClose={() => setRuling(null)} />}
    </>
  );
}

/** The scope of the rules for a provider, live or demo. */
const scopeOf = (mode: "live" | "demo", provider: "jupiter" | "hyperliquid" | "phoenix" | "strike"): PerpScope => (provider === "jupiter" ? (mode === "live" ? "jupLive" : "jupDemo") : mode === "live" ? "live" : "demo");

function SettingsBody({ mode, onClose, onRules }: { mode: "live" | "demo"; onClose: () => void; onRules: (scope: PerpScope) => void }) {
  const t = useTranslations("perps");
  const cm = useTranslations("nav");
  const pv = useTranslations("providers");
  const { provider, choose: setProvider } = usePerpProvider();
  const jup = useJupiterWallet();
  const { evmWallets, paperSigner, replayAddress, signerFor, adopt, disconnect } = useSigningWallet();
  const [wallet, chooseWallet] = usePerpsWallet(evmWallets);
  const wallets = evmWallets;
  const [picking, setPicking] = useState(false);
  // What is being chosen here, applied only on Save.
  const [draft, setDraft] = useState(provider);
  const [evmPick, setEvmDraft] = useState<string | null>(null);
  const evmDraft = evmPick ?? wallet;
  const rulesScope = scopeOf(mode, draft);
  const rules = usePerpAlerts(rulesScope);
  const [solPick, setSolDraft] = useState<string | null>(null);
  const solDraft = solPick ?? jup.address;
  // Phoenix's demo is the on-chain demo account of the wallet that signs for the app, so choosing the wallet here is choosing that one.
  const [phxPick, setPhxDraft] = useState<string | null>(null);
  const phxNow = paperSigner?.address ?? null;
  const phxDraft = phxPick ?? phxNow;
  const phxChanged = draft === "phoenix" && phxDraft !== null && phxDraft !== phxNow;
  const current = PROVIDERS.find((p) => p.id === draft) ?? PROVIDERS[0];
  const changed = draft !== provider || (evmDraft ?? null) !== (wallet ?? null) || solDraft !== jup.address || phxChanged;
  const save = () => {
    if (draft !== provider) setProvider(draft);
    if (evmDraft && evmDraft !== wallet) chooseWallet(evmDraft);
    if (solDraft && solDraft !== jup.address) jup.choose(solDraft);
    if (phxChanged && phxDraft) {
      const s = phxDraft === replayAddress ? null : signerFor(phxDraft);
      if (s) adopt(s);
      else disconnect();
    }
    onClose();
  };
  const solName = (a: string) => jup.options.find((o) => o.address === a)?.name ?? "";
  return (
    <>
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
            <PopoverContent align="end" className="w-64 gap-0 rounded-none border border-border bg-card p-1 shadow-none ring-0">
              {PROVIDERS.map((p) => (
                <button key={p.id} type="button" disabled={p.soon} onClick={() => { if (p.id !== "strike") setDraft(p.id); setPicking(false); }} className="flex h-10 w-full items-center justify-between gap-2 px-2.5 text-left text-sm font-bold transition-colors hover:bg-secondary disabled:pointer-events-none disabled:opacity-50">
                  <span className="flex items-center gap-2"><p.icon className="size-4" /> {p.name}{p.id === "jupiter" && <span className="text-xs font-normal text-primary">({pv("recommended")})</span>}</span>
                  {p.soon ? <span className="text-xs font-normal text-muted-foreground">{cm("comingSoon")}</span> : p.id === draft && <Check className="size-4 text-primary" aria-hidden />}
                </button>
              ))}
            </PopoverContent>
          </Popover>
        </div>
        {draft === "jupiter" && solDraft && (
          <div className="flex items-center justify-between gap-4 border-b border-border/60 px-4 py-4 last:border-b-0">
            <span className="text-sm font-bold">{t("settingsWallet")}</span>
            <PerpsWalletPicker
              wallet={solDraft}
              wallets={jup.options.map((o) => o.address)}
              onChoose={setSolDraft}
              nameOf={solName}
              label={t("jupWallet")}
              note={t("jupWalletNote")}
              className="h-10 w-44 bg-background/60" hideAddress
              footer={
                <Link href="/wallets" className="mt-1 flex h-10 w-full items-center gap-2 border-t border-border px-2.5 text-sm font-bold transition-colors hover:bg-secondary">
                  <Plus className="size-4 shrink-0" aria-hidden /> {t("addWalletLink")}
                </Link>
              }
            />
          </div>
        )}
        {draft === "phoenix" && phxDraft && (
          <div className="flex items-center justify-between gap-4 border-b border-border/60 px-4 py-4 last:border-b-0">
            <span className="text-sm font-bold">{t("settingsWallet")}</span>
            <PerpsWalletPicker
              wallet={phxDraft}
              wallets={jup.options.map((o) => o.address)}
              onChoose={setPhxDraft}
              nameOf={solName}
              label={t("phoenixWallet")}
              note={t("phoenixWalletNote")}
              className="h-10 w-44 bg-background/60" hideAddress
              footer={
                <Link href="/wallets" className="mt-1 flex h-10 w-full items-center gap-2 border-t border-border px-2.5 text-sm font-bold transition-colors hover:bg-secondary">
                  <Plus className="size-4 shrink-0" aria-hidden /> {t("addWalletLink")}
                </Link>
              }
            />
          </div>
        )}
        {draft === "hyperliquid" && evmDraft && wallets.length > 0 && (
          <div className="flex items-center justify-between gap-4 border-b border-border/60 px-4 py-4 last:border-b-0">
            <span className="text-sm font-bold">{t("settingsWallet")}</span>
            <PerpsWalletPicker wallet={evmDraft} wallets={wallets} onChoose={setEvmDraft} label={t("liveWallet")} note={t("liveWalletNote")} className="h-10 w-44 bg-background/60" hideAddress />
          </div>
        )}
        {(draft === "jupiter" || draft === "hyperliquid" || draft === "phoenix") && (
          <div className="flex items-center justify-between gap-4 border-b border-border/60 px-4 py-4 last:border-b-0">
            <span className="text-sm font-bold">{t("rules")}</span>
            <button type="button" onClick={() => onRules(rulesScope)} className="flex h-10 w-44 items-center justify-between gap-2 border border-input bg-background/60 px-3 text-sm font-bold transition-colors hover:border-primary/50">
              <span className="flex min-w-0 items-center gap-2"><BellRing className={cn("size-4 shrink-0", rules.on && "text-primary")} aria-hidden /> <span className="truncate">{rules.on ? t("rulesOn") : t("rulesOff")}</span></span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            </button>
          </div>
        )}
      </div>
      <div className="flex items-center justify-end gap-4">
        <button type="button" onClick={onClose} className="inline-flex h-11 items-center px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">{t("settingsDiscard")}</button>
        <button type="button" onClick={save} disabled={!changed} className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold disabled:opacity-50">{t("settingsSave")}</button>
      </div>
    </>
  );
}
