"use client";

import { ArrowDownToLine, ArrowUpFromLine, Info } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { askDemo } from "@/components/demo/demoMode";
import { DepositDialog } from "@/components/DepositDialog";
import { Hint } from "@/components/Hint";
import { TransferDialog } from "@/components/TransferDialog";
import { useDepositWallets } from "@/components/useDepositWallets";

const USDC = { mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", symbol: "USDC", name: "USD Coin" };

/** Deposit and Withdraw for USDC on Solana. Demo holds no money, so there either one first asks to switch to live: no live wallet is shown until then. */
export function DashboardFunds({ demo }: { demo: boolean }) {
  const t = useTranslations("overview");
  const wallets = useDepositWallets().filter((w) => !w.address.startsWith("0x"));
  const [open, setOpen] = useState<"deposit" | "withdraw" | null>(null);
  const press = (what: "deposit" | "withdraw") => (demo ? askDemo(false) : setOpen(what));
  if (!demo && wallets.length === 0) return null;
  const button = "cut-btn inline-flex h-11 flex-1 items-center justify-center gap-2 px-6 text-sm font-bold sm:flex-none";
  return (
    <div className="flex items-center gap-3">
      <button type="button" onClick={() => press("deposit")} className={`${button} cut-btn-solid`}>
        <ArrowDownToLine className="size-4" aria-hidden /> {t("deposit")}
      </button>
      <button type="button" onClick={() => press("withdraw")} className={button}>
        <ArrowUpFromLine className="size-4" aria-hidden /> {t("withdraw")}
      </button>
      <Hint text={t("feesNote")} className="inline-flex text-muted-foreground no-underline hover:text-foreground">
        <Info className="size-4" aria-label={t("feesNote")} />
      </Hint>
      <DepositDialog open={open === "deposit"} onClose={() => setOpen(null)} wallets={wallets} />
      {open === "withdraw" && <TransferDialog open onClose={() => setOpen(null)} onDone={() => {}} target={{ ...USDC, wallet: wallets[0].address }} />}
    </div>
  );
}
