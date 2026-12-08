"use client";

import { Coins } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { TestSolDialog } from "@/components/paper/TestSolDialog";
import { usePaperAccount } from "@/components/paper/usePaperAccount";

/**
 * Said up front on the demo perps screens when the wallet that signs has too little test SOL for the network fee, so the person learns it before filling in an order and not
 * when the wallet is asked to sign. It shows only while there is something to do: its one button opens the Get test SOL dialog, and it goes once the wallet holds enough.
 */
export function TestSolNotice() {
  const t = useTranslations("perps");
  const c = useTranslations("common");
  const p = usePaperAccount();
  const [open, setOpen] = useState(false);
  if (!p.signer || !p.lowFee) return null;
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border border-border bg-secondary p-3">
        <div className="grid size-8 shrink-0 place-items-center border border-border text-primary">
          <Coins className="size-4" strokeWidth={1.75} aria-hidden />
        </div>
        <p className="min-w-0 flex-1 basis-56 text-sm text-pretty">{p.account ? t("solNearlyOut") : t("solOpening", { needed: p.needed })}</p>
        <button type="button" onClick={() => setOpen(true)} className="cut-btn cut-btn-solid inline-flex h-9 shrink-0 items-center whitespace-nowrap px-4 text-sm font-bold">
          {t("solGet")}
        </button>
      </div>
      <TestSolDialog open={open} onClose={() => setOpen(false)} signer={p.signer} balance={p.fee} needed={p.needed} opening={!p.account} continueLabel={c("close")} onContinue={() => setOpen(false)} onGot={p.again} />
    </>
  );
}
