"use client";

import { FlaskConical, Wallet, Zap } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Section } from "@/components/kit/kit";
import { Skeleton } from "@/components/ui/skeleton";
import { PnlCardDialog, ShareButton } from "@/components/PnlCardDialog";
import { PositionRows } from "@/components/PositionRows";
import { TestSolDialog } from "@/components/paper/TestSolDialog";
import { PaperTradeDialog } from "@/components/paper/PaperTradeDialog";
import { usePaperAccount } from "@/components/paper/usePaperAccount";
import { useSettings } from "@/components/SettingsProvider";
import { useTokenBriefs } from "@/components/useTokenBriefs";
import { paperTokenHref, readTrade } from "@/lib/paper/link.ts";
import type { ChainId } from "@/lib/chain/chains.ts";
import { positionCard, type PnlCardData } from "@/lib/pnlCard.ts";
import { paperPositions, unopenedAccount } from "@/lib/paper/positions.ts";

/**
 * What a token's demo trading page has where the live page has "Your position": the demo position in this token, and Buy and Sell that open the demo trade dialog. Live
 * trading is the link on the left, where the live page has Demo trade. A token on any chain trades from the one demo account, in dollars; the first buy opens the account
 * in the same approval. An address with `?trade=buy` (or sell) opens that dialog on arrival once the account is known.
 */
export function PaperTokenSection({ token, now, chain = "solana" }: { token: { mint: string; symbol: string; name: string; logo: string | null }; now: number; chain?: ChainId }) {
  const t = useTranslations("demo");
  const c = useTranslations("common");
  const p = usePaperAccount();
  const { settings } = useSettings();
  const [card, setCard] = useState<PnlCardData | null>(null);
  const tokenBriefs = useTokenBriefs([token.mint], chain, 10_000);
  const [dialog, setDialog] = useState<"buy" | "sell" | null>(null);
  const [sol, setSol] = useState<"buy" | "sell" | null>(null);
  const [auto, setAuto] = useState<"buy" | "sell" | null>(() => (typeof window === "undefined" ? null : readTrade(window.location.search)));

  const tokenUsd = tokenBriefs[token.mint]?.priceUsd;
  const same = (a: string, b: string) => (chain === "solana" ? a === b : a.toLowerCase() === b.toLowerCase());
  const positions = useMemo(() => paperPositions((p.account?.holdings ?? []).filter((h) => h.chain === chain && same(h.mint, token.mint)), () => (tokenUsd && tokenUsd > 0 ? tokenUsd : null)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `same` only reads `chain`
    [p.account, token.mint, tokenUsd, chain]);

  const shareCard = positions[0] ? positionCard(positions[0], { symbol: token.symbol, name: token.name, logo: token.logo ?? tokenBriefs[token.mint]?.logo }, { paper: true, hide: settings.hideBalances, doodle: chain }) : null;

  /** Asks for a trade: with too little test SOL for the network fee, the Get test SOL dialog comes first. */
  const ask = useCallback((side: "buy" | "sell") => (p.lowFee ? setSol(side) : setDialog(side)), [p.lowFee]);

  // Arriving with ?trade=...: open that dialog once the account is known, then take the word out of the address.
  useEffect(() => {
    if (!auto || !p.replayChecked || p.reading) return;
    const id = setTimeout(() => {
      if (p.signer) ask(auto);
      setAuto(null);
      window.history.replaceState(null, "", `${window.location.pathname}${chain !== "solana" ? `?chain=${chain}` : ""}`);
    }, 0);
    return () => clearTimeout(id);
  }, [auto, p.replayChecked, p.reading, p.signer, ask, chain]);

  const live = (
    <Link href={chain !== "solana" ? `/token/${token.mint}?chain=${chain}` : `/token/${token.mint}`} className="mr-auto inline-flex h-9 items-center gap-2 border border-border px-3 text-sm font-bold transition-colors hover:border-primary/50">
      <Zap className="size-4 text-primary" aria-hidden /> {t("liveTrading")}
    </Link>
  );
  const ready = Boolean(p.signer && !p.reading && !p.failed);
  /** Still finding out which wallet signs and what its demo account holds: nothing is said about setting up until that is known. */
  const checking = !p.replayChecked || p.reading;
  const account = p.signer ? (p.account ?? unopenedAccount(p.signer.address)) : null;

  return (
    <Section title={t("yourPosition")} icon={FlaskConical} action={
      <span className="flex items-center gap-3">
        <Link href="/demo" className="corners-diag inline-block text-sm whitespace-nowrap text-muted-foreground underline underline-offset-4 hover:text-foreground">{t("viewAccount")}</Link>
        {positions.length > 0 && <ShareButton onClick={() => setCard(shareCard)} disabled={!shareCard} />}
      </span>
    }>
      <div className="px-4">
        {positions.length > 0 ? (
          <PositionRows positions={positions} now={now} briefs={tokenBriefs} hrefFor={(m) => paperTokenHref(m, undefined, chain)} />
        ) : checking ? (
          <div className="py-4"><Skeleton className="h-5 w-56 max-w-full" /></div>
        ) : (
          <p className="py-4 text-sm text-muted-foreground">{ready ? (token.symbol ? t("holdNone", { symbol: token.symbol }) : t("holdNoneThis")) : t("setUpToPractice")}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-4 py-3">
        {live}
        {checking ? (
          <Skeleton className="h-9 w-20" />
        ) : ready ? (
          <>
            <button type="button" onClick={() => ask("buy")} className="inline-flex h-9 items-center border border-primary bg-primary px-5 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90">
              {c("buy")}
            </button>
            {positions.length > 0 && (
              <button type="button" onClick={() => ask("sell")} className="inline-flex h-9 items-center border border-destructive bg-destructive/10 px-5 text-sm font-bold text-destructive transition-colors hover:bg-destructive hover:text-white">
                {c("sell")}
              </button>
            )}
          </>
        ) : (
          <Link href="/demo" className="inline-flex h-9 items-center gap-2 whitespace-nowrap border border-primary bg-primary px-5 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90">
            <Wallet className="size-4 shrink-0" aria-hidden /> {t("setUpAccount")}
          </Link>
        )}
      </div>

      <PnlCardDialog card={card} onClose={() => setCard(null)} />
      {p.signer && (
        <TestSolDialog
          open={sol !== null}
          onClose={() => setSol(null)}
          signer={p.signer}
          balance={p.fee}
          needed={p.needed}
          opening={!p.account}
          continueLabel={sol === "sell" ? c("sell") : c("buy")}
          onContinue={() => {
            const next = sol;
            setSol(null);
            if (next) setDialog(next);
          }}
          onGot={p.again}
        />
      )}
      {dialog && p.signer && account && (
        <PaperTradeDialog key={dialog} startSide={dialog} initial={token} chain={chain} open onClose={() => setDialog(null)} account={account} opened={Boolean(p.account)} trader={p.signer.address} signer={p.signer} onDone={(next) => void p.refresh(next, p.account)} />
      )}
    </Section>
  );
}
