"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { ShieldAlert, UserRoundPlus } from "lucide-react";
import { Modal } from "@/components/kit/Modal";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import type { CopyProposal } from "@/lib/agent/copyProposal.ts";
import { COPY_CHANGE_EVENT, PAPER_TRADE_DONE_EVENT, PROPOSAL_RESULT_EVENT } from "@/lib/paper/events.ts";
import type { TypedData } from "@/lib/perps/hyperliquid.ts";
import { EvmCancelled } from "@/lib/wallet/evm.ts";

type Opened = { proposal: CopyProposal; agentId?: string; key: number };
type Start = { details: string; wallet: string | null; typedData?: TypedData; nonce?: number };

const declined = (e: unknown) => e instanceof EvmCancelled || /reject|declin|denied|cancel|closed/i.test(e instanceof Error ? e.message : "");

/**
 * Where a change to copy trading that a CoTrader suggested is reviewed, from whichever screen the chat is on. Pressing Review on its card opens this dialog: it says what would
 * change, and nothing happens until the person agrees here. A copy that trades a wallet of theirs (real money) is only made once that wallet has signed it: the server checks the
 * signature before it changes anything.
 */
export function CopyChangeHost() {
  const [open, setOpen] = useState<Opened | null>(null);
  useEffect(() => {
    const on = (e: Event) => {
      const { agentId, ...proposal } = ((e as CustomEvent<CopyProposal & { agentId?: string }>).detail ?? {}) as CopyProposal & { agentId?: string };
      if (proposal.kind === "copy" && proposal.change) setOpen({ proposal, agentId, key: Date.now() });
    };
    window.addEventListener(COPY_CHANGE_EVENT, on);
    return () => window.removeEventListener(COPY_CHANGE_EVENT, on);
  }, []);
  if (!open) return null;
  return <Review key={open.key} proposal={open.proposal} agentId={open.agentId} onClose={() => setOpen(null)} />;
}

function Review({ proposal, agentId, onClose: close }: Omit<Opened, "key"> & { onClose: () => void }) {
  const t = useTranslations("perps");
  // However the review ends, the card in the chat shows whether the change was made.
  const made = useRef(false);
  const onClose = () => {
    window.dispatchEvent(new CustomEvent(PROPOSAL_RESULT_EVENT, { detail: { agentId, proposal, result: made.current ? "placed" : "declined" } }));
    close();
  };
  const c = useTranslations("common");
  const { evmSignerFor } = useSigningWallet();
  const [start, setStart] = useState<Start | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // What it would do now, and what the wallet would sign: the server says, from the person's copies as they are at this moment.
  useEffect(() => {
    let live = true;
    void (async () => {
      const res = await fetch("/api/perps/copy/change", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ change: proposal.change, step: "start" }) }).catch(() => null);
      const j = (await res?.json().catch(() => null)) as (Start & { error?: string }) | null;
      if (!live) return;
      if (!res?.ok || !j) setError(j?.error ?? t("copyFailed"));
      else setStart(j);
    })();
    return () => {
      live = false;
    };
  }, [proposal, t]);

  const confirm = async () => {
    if (!start || busy) return;
    setBusy(true);
    setError(null);
    try {
      let signed: { nonce: number; signature: string } | null = null;
      if (start.wallet && start.typedData && start.nonce !== undefined) {
        const signer = evmSignerFor(start.wallet);
        if (!signer) throw new Error(t("copyNoWallet"));
        signed = { nonce: start.nonce, signature: await signer.signTypedData(start.typedData) };
      }
      const res = await fetch("/api/perps/copy/change", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ change: proposal.change, step: "apply", ...(signed ?? {}) }) });
      const j = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) throw new Error(j?.error ?? t("copyFailed"));
      made.current = true;
      window.dispatchEvent(new CustomEvent(PAPER_TRADE_DONE_EVENT, { detail: { agentId, text: t("copyDoneText", { summary: start.details }), title: t("copyDoneTitle"), card: null } }));
      onClose();
    } catch (e) {
      setError(declined(e) ? t("copyDeclined") : e instanceof Error && e.message ? e.message : t("copyFailed"));
      setBusy(false);
    }
  };

  const live = !!start?.wallet;
  return (
    <Modal
      open
      onClose={onClose}
      title={t("copyReviewTitle")}
      className="sm:max-w-md"
      footer={
        <>
          <button type="button" onClick={onClose} className="mr-auto inline-flex h-9 items-center px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">
            {c("cancel")}
          </button>
          <button type="button" disabled={!start || busy} onClick={() => void confirm()} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold transition-transform active:scale-[0.97] disabled:opacity-50">
            <UserRoundPlus className="size-4" aria-hidden /> {busy ? t("copySigning") : live ? t("copySign") : t("copyConfirm")}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm font-bold leading-relaxed">{start?.details ?? proposal.summary}</p>
        {live && (
          <p className="flex items-start gap-2 border border-border bg-secondary p-3 text-sm text-muted-foreground">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
            <span>{t("copyLiveNote")}</span>
          </p>
        )}
        {!start && !error && <p className="text-sm text-muted-foreground">{t("copyLoading")}</p>}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
    </Modal>
  );
}
