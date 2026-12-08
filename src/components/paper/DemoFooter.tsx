"use client";

import { Check, Copy, RotateCcw, Zap } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { shortMint } from "@/lib/format.ts";

/**
 * The foot of both Demo tabs, worded the same: the demo account's address (or that it opens with the first trade), the trade count and the wallet in use with its switch,
 * and Reset account once there is something to start over from.
 */
export function DemoFooter({ address, opened, tradeCount, onChooseWallet, onReset, liveHref, noWallet }: { address: string; opened: boolean; tradeCount: bigint; onChooseWallet: () => void; /** Absent until there is something to reset. */ onReset?: () => void; /** Where the same trading is done with real money. */ liveHref?: string; /** The account is kept here, not on a Solana wallet: no address or wallet to show. */ noWallet?: boolean }) {
  const t = useTranslations("demo");
  const pp = useTranslations("perps");
  const c = useTranslations("common");
  const { isReplayWallet, hasReplayWallet, disconnect } = useSigningWallet();
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      {!noWallet && <div className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
        {opened ? (
          <p className="flex items-center gap-1">
            <span>{t("accountAddr", { address: shortMint(address) })}</span>
            <button
              type="button"
              onClick={() => void navigator.clipboard?.writeText(address).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)))}
              aria-label={copied ? t("addressCopied") : t("copyAccount")}
              title={copied ? c("copied") : address}
              className="grid size-6 shrink-0 place-items-center transition-colors hover:text-foreground"
            >
              {copied ? <Check className="size-3.5 text-primary" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
            </button>
          </p>
        ) : (
          <p>{t("opensFirst")}</p>
        )}
        <p>
          {opened && <>{t("tradeCount", { count: Number(tradeCount) })} · </>}
          {isReplayWallet ? t("strykeWallet") : t("connectedWallet")} ·{" "}
          <button type="button" onClick={onChooseWallet} className="underline underline-offset-4 hover:text-foreground">{t("useAnother")}</button>
          {!isReplayWallet && hasReplayWallet && (
            <>
              {" "}·{" "}
              <button type="button" onClick={disconnect} className="underline underline-offset-4 hover:text-foreground">{t("useStryke")}</button>
            </>
          )}
        </p>
      </div>}
      <div className="flex flex-wrap items-center gap-3">
        {liveHref && (
          <Link href={liveHref} className="inline-flex h-9 shrink-0 items-center gap-2 border border-border px-3 text-sm font-bold whitespace-nowrap transition-colors hover:border-primary/50"><Zap className="size-4 text-primary" aria-hidden /> {t("liveTrading")}</Link>
        )}
        {onReset && (
          <button type="button" onClick={onReset} className="inline-flex h-9 shrink-0 items-center gap-2 border border-destructive/50 px-4 text-sm font-bold text-destructive transition-colors hover:border-destructive hover:bg-destructive hover:text-white">
            <RotateCcw className="size-4" aria-hidden /> {pp("resetAccount")}
          </button>
        )}
      </div>
    </div>
  );
}
