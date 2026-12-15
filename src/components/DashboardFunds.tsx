"use client";

import { ArrowDownToLine, ArrowUpFromLine, Info } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { askDemo } from "@/components/demo/demoMode";
import { DepositDialog } from "@/components/DepositDialog";
import { Hint } from "@/components/Hint";
import { TransferDialog } from "@/components/TransferDialog";
import { useDepositWallets } from "@/components/useDepositWallets";
import { cn } from "@/lib/utils";

const USDC = { mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", symbol: "USDC", name: "USD Coin" };

/** Deposit and Withdraw for USDC, as a small joined control at the foot of the Portfolio tile, the size of the P&L tile's range buttons. Demo holds no money, so there either one first asks to switch to live: no live wallet is shown until then. */
export function DashboardFunds({ demo, big = false }: { demo: boolean; /** With next to no USDC there is one thing to do: a full-width Deposit button. */ big?: boolean }) {
  const t = useTranslations("overview");
  const wallets = useDepositWallets();
  // USDC comes in on any supported chain, so every wallet can take a deposit. Sending it out from here is from the Solana one.
  const solana = wallets.find((w) => !w.address.startsWith("0x"));
  const [open, setOpen] = useState<"deposit" | "withdraw" | null>(null);
  const press = (what: "deposit" | "withdraw") => (demo ? askDemo(false) : setOpen(what));
  if (!demo && wallets.length === 0) return null;
  const cell = "grid h-5 w-7 place-items-center text-muted-foreground transition-colors hover:bg-primary/20 hover:text-primary";
  return (
    <>
      {big ? (
        <div data-wide className="flex items-center gap-2">
          <button type="button" onClick={() => press("deposit")} className="cut-btn cut-btn-solid inline-flex h-10 flex-1 items-center justify-center gap-2 px-3 text-sm font-bold">
            <ArrowDownToLine className="size-4" aria-hidden /> {t("deposit")}
          </button>
          <Hint text={t("feesNote")} className="inline-flex shrink-0 text-muted-foreground no-underline hover:text-foreground">
            <Info className="size-4" aria-label={t("feesNote")} />
          </Hint>
        </div>
      ) : (
      <div className="flex items-stretch divide-x divide-border border border-border">
        <button type="button" onClick={() => press("deposit")} aria-label={t("deposit")} title={t("deposit")} className={cell}>
          <ArrowDownToLine className="size-3" aria-hidden />
        </button>
        <button type="button" disabled={!demo && !solana} onClick={() => press("withdraw")} aria-label={t("withdraw")} title={t("withdraw")} className={cell}>
          <ArrowUpFromLine className="size-3" aria-hidden />
        </button>
        <Hint text={t("feesNote")} className={cn(cell, "cursor-help no-underline")}>
          <Info className="size-3" aria-label={t("feesNote")} />
        </Hint>
      </div>
      )}
      <DepositDialog open={open === "deposit"} onClose={() => setOpen(null)} wallets={wallets} />
      {open === "withdraw" && solana && <TransferDialog open onClose={() => setOpen(null)} onDone={() => {}} target={{ ...USDC, wallet: solana.address }} />}
    </>
  );
}
