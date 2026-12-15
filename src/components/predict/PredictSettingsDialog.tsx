"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Modal } from "@/components/kit/Modal";
import { PerpsWalletPicker } from "@/components/perps/PerpsWalletPicker";
import { useJupiterWallet } from "@/components/perps/useJupiterWallet";

/** Predict settings: the Solana wallet live trades are made with. Nothing changes until Save; Discard (or closing) leaves it as it was. It is the same wallet Jupiter perps use. */
export function PredictSettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTranslations("predict");
  return (
    <Modal open={open} onClose={onClose} title={t("settingsTitle")} className="gap-4 sm:max-w-md">
      {open && <Body onClose={onClose} />}
    </Modal>
  );
}

function Body({ onClose }: { onClose: () => void }) {
  const t = useTranslations("predict");
  const p = useTranslations("perps");
  const jup = useJupiterWallet();
  const [pick, setPick] = useState<string | null>(null);
  const draft = pick ?? jup.address;
  const changed = draft !== null && draft !== jup.address;
  const nameOf = (a: string) => jup.options.find((o) => o.address === a)?.name ?? "";
  return (
    <>
      <div className="border border-border">
        <div className="flex items-center justify-between gap-4 px-4 py-4">
          <span className="text-sm font-bold">{t("tradeWallet")}</span>
          {draft ? (
            <PerpsWalletPicker
              wallet={draft}
              wallets={jup.options.map((o) => o.address)}
              onChoose={setPick}
              nameOf={nameOf}
              label={t("tradeWallet")}
              note={t("tradeWalletNote")}
              className="h-10 w-44 bg-background/60"
              hideAddress
              footer={
                <Link href="/wallets" className="mt-1 flex h-10 w-full items-center gap-2 border-t border-border px-2.5 text-sm font-bold transition-colors hover:bg-secondary">
                  <Plus className="size-4 shrink-0" aria-hidden /> {p("addWalletLink")}
                </Link>
              }
            />
          ) : (
            <Link href="/wallets" className="corners-diag inline-block text-sm font-bold underline underline-offset-4 hover:text-primary">{t("liveConnect")}</Link>
          )}
        </div>
      </div>
      <div className="flex items-center justify-end gap-4">
        <button type="button" onClick={onClose} className="inline-flex h-11 items-center px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">{p("settingsDiscard")}</button>
        <button type="button" onClick={() => { if (draft) jup.choose(draft); onClose(); }} disabled={!changed} className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold disabled:opacity-50">{p("settingsSave")}</button>
      </div>
    </>
  );
}
