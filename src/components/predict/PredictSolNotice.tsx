"use client";

import { Coins } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { TestSolDialog } from "@/components/paper/TestSolDialog";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { devnetSol } from "@/lib/paper/account";

/** Test SOL a Predict order needs: its fee, and the rent of the prediction account the first one opens. */
const NEEDED = 0.01;

/** Said up front on a market when the wallet that signs has too little test SOL for the network fee. It shows only while there is something to do, and goes once the wallet holds enough. */
export function PredictSolNotice() {
  const t = useTranslations("predict");
  const c = useTranslations("common");
  const { paperSigner: signer } = useSigningWallet();
  const owner = signer?.address ?? null;
  const [sol, setSol] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!owner) return;
    let alive = true;
    void devnetSol(owner).then(
      (v) => alive && setSol(v),
      () => alive && setSol(null),
    );
    return () => {
      alive = false;
    };
  }, [owner, tries]);
  if (!signer || sol === null || sol >= NEEDED) return null;
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border border-border bg-secondary p-3">
        <div className="grid size-8 shrink-0 place-items-center border border-border text-primary">
          <Coins className="size-4" strokeWidth={1.75} aria-hidden />
        </div>
        <p className="min-w-0 flex-1 basis-56 text-sm text-pretty">{t("solNotice")}</p>
        <button type="button" onClick={() => setOpen(true)} className="cut-btn cut-btn-solid inline-flex h-9 shrink-0 items-center whitespace-nowrap px-4 text-sm font-bold">
          {t("solGet")}
        </button>
      </div>
      <TestSolDialog open={open} onClose={() => setOpen(false)} signer={signer} balance={sol} needed={NEEDED} opening={false} continueLabel={c("close")} onContinue={() => setOpen(false)} onGot={() => setTries((n) => n + 1)} />
    </>
  );
}
