"use client";

import { Check, Copy, Download, RotateCcw, Zap } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { shortMint } from "@/lib/format.ts";
import { exportRows, toCsv } from "@/lib/paper/exportHistory.ts";
import { fetchPaperHistory } from "@/lib/paper/history.ts";

/**
 * The foot of both Demo tabs, worded the same: the demo account's address (or that it opens with the first trade), the trade count and the wallet in use with its switch,
 * and Reset account once there is something to start over from.
 */
export function DemoFooter({ address, opened, tradeCount, onChooseWallet, onReset, liveHref, noWallet, exportable }: { address: string; opened: boolean; tradeCount: bigint; onChooseWallet: () => void; /** Absent until there is something to reset. */ onReset?: () => void; /** Where the same trading is done with real money. */ liveHref?: string; /** The account is kept here, not on a Solana wallet: no address or wallet to show. */ noWallet?: boolean; /** The account is on the chain, so its trades can be saved as a file (spot and perps together). */ exportable?: boolean }) {
  const t = useTranslations("demo");
  const pp = useTranslations("perps");
  const c = useTranslations("common");
  const { isReplayWallet, hasReplayWallet, disconnect, paperSigner } = useSigningWallet();
  const [copied, setCopied] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportFailed, setExportFailed] = useState(false);
  /** Reads the account's trades from the chain and saves them, with the transaction that holds each, as a CSV file. */
  const exportTrades = async () => {
    if (exporting || !address) return;
    setExporting(true);
    setExportFailed(false);
    try {
      const read = await fetchPaperHistory(address, paperSigner?.address ?? "");
      const url = URL.createObjectURL(new Blob([toCsv(exportRows(read))], { type: "text/csv" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "stryke-demo-trades.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setExportFailed(true);
    } finally {
      setExporting(false);
    }
  };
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
        {exportable && opened && tradeCount > 0n && (
          <span className="flex items-center gap-2">
            {exportFailed && <span role="alert" className="text-xs text-destructive">{pp("exportFailed")}</span>}
            <button type="button" onClick={() => void exportTrades()} disabled={exporting} className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground disabled:opacity-50">
              <Download className="size-3.5" aria-hidden /> {pp("exportTrades")}
            </button>
          </span>
        )}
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
