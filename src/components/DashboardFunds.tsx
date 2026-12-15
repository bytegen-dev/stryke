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

/** Deposit and Withdraw for USDC on Solana, as a small joined control at the foot of the Portfolio tile, the size of the P&L tile's range buttons. Demo holds no money, so there either one first asks to switch to live: no live wallet is shown until then. */
export function DashboardFunds({ demo }: { demo: boolean }) {
  const t = useTranslations("overview");
  const wallets = useDepositWallets().filter((w) => !w.address.startsWith("0x"));
  const [open, setOpen] = useState<"deposit" | "withdraw" | null>(null);
  const press = (what: "deposit" | "withdraw") => (demo ? askDemo(false) : setOpen(what));
  if (!demo && wallets.length === 0) return null;
  const cell = "grid h-5 w-7 place-items-center text-muted-foreground transition-colors hover:bg-primary/20 hover:text-primary";
  return (
    <>
      <div className="flex items-stretch divide-x divide-border border border-border">
        <button type="button" onClick={() => press("deposit")} aria-label={t("deposit")} title={t("deposit")} className={cell}>
          <ArrowDownToLine className="size-3" aria-hidden />
        </button>
        <button type="button" onClick={() => press("withdraw")} aria-label={t("withdraw")} title={t("withdraw")} className={cell}>
          <ArrowUpFromLine className="size-3" aria-hidden />
        </button>
        <Hint text={t("feesNote")} className={cn(cell, "cursor-help no-underline")}>
          <Info className="size-3" aria-label={t("feesNote")} />
        </Hint>
      </div>
      <DepositDialog open={open === "deposit"} onClose={() => setOpen(null)} wallets={wallets} />
      {open === "withdraw" && <TransferDialog open onClose={() => setOpen(null)} onDone={() => {}} target={{ ...USDC, wallet: wallets[0].address }} />}
    </>
  );
}
