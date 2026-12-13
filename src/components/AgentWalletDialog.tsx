"use client";

import { Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Toggle } from "@/components/kit/kit";
import { Modal } from "@/components/kit/Modal";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { MarkLoader } from "@/components/MarkLoader";
import { useMoney } from "@/components/SettingsProvider";
import { Input } from "@/components/ui/input";
import type { Agent } from "@/lib/agent/profile.ts";
import type { AgentTrade } from "@/lib/agentWallet/store.ts";
import { shortMint } from "@/lib/format.ts";
import { pushToast } from "@/lib/toasts.ts";
import { cn } from "@/lib/utils";

interface Loaded {
  available: boolean;
  wallet: { address: string; maxOrderUsd: number; maxDayUsd: number; stopped: boolean } | null;
  holdings?: { sol: number; usdc: number; tokens: { mint: string; amount: number }[] };
  trades?: AgentTrade[];
  own?: string[];
  minSol?: number;
}

const link = "text-sm font-bold text-primary underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:no-underline";

/** A CoTrader's own wallet: making it, funding it, limiting it, stopping it, taking the money back, and what has been done with it. */
export function AgentWalletDialog({ agent, onClose }: { agent: Agent | null; onClose: () => void }) {
  const t = useTranslations("agentWallet");
  return (
    <Modal open={agent !== null} onClose={onClose} title={agent ? t("title", { name: agent.name }) : ""} className="sm:max-w-xl">
      {agent && <Body key={agent.id} agent={agent} />}
    </Modal>
  );
}

function Body({ agent }: { agent: Agent }) {
  const t = useTranslations("agentWallet");
  const money = useMoney();
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [limits, setLimits] = useState<{ order: string; day: string } | null>(null);
  const [to, setTo] = useState("");
  const url = `/api/agent/${agent.id}/wallet`;

  const load = useCallback(async () => {
    const res = await fetch(url, { cache: "no-store" });
    const j = (await res.json().catch(() => ({}))) as Loaded & { error?: string };
    if (!res.ok) return setError(j.error ?? t("error"));
    setData(j);
    if (j.wallet) setLimits((had) => had ?? { order: String(j.wallet!.maxOrderUsd), day: String(j.wallet!.maxDayUsd) });
  }, [url, t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function send(what: string, method: "POST" | "PATCH", body: object, said?: string) {
    setBusy(what);
    setError(null);
    try {
      const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) setError(j.error ?? t("error"));
      else if (said) pushToast({ id: `wallet:${Date.now()}`, title: said, body: agent.name, tone: "good", kind: "info", silent: true });
      await load();
    } catch {
      setError(t("error"));
    } finally {
      setBusy(null);
    }
  }

  const alert = error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">{error}</p>;
  if (!data) return alert || <div className="grid h-32 place-items-center"><MarkLoader className="size-6" /></div>;
  if (!data.available) return <p className="text-sm text-muted-foreground">{t("unavailable")}</p>;

  if (!data.wallet) {
    return (
      <>
        <p className="text-sm leading-relaxed text-muted-foreground">{t("intro", { name: agent.name })}</p>
        {alert}
        <button type="button" onClick={() => void send("create", "POST", { action: "create" })} disabled={busy !== null} className="cut-btn cut-btn-solid inline-flex h-11 items-center justify-center gap-2 px-6 text-sm font-bold disabled:opacity-60">
          {busy === "create" && <MarkLoader className="size-4" />} {t("create")}
        </button>
      </>
    );
  }

  const { wallet, holdings, trades = [], own = [], minSol = 0 } = data;
  const symbol = (mint: string) => trades.find((x) => x.mint === mint)?.symbol ?? shortMint(mint);
  const destination = own.includes(to) ? to : (own[0] ?? "");

  return (
    <>
      <p className="text-sm leading-relaxed text-muted-foreground">{t("intro", { name: agent.name })}</p>
      {alert}

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-bold">{t("deposit")}</span>
        <button type="button" onClick={() => void navigator.clipboard.writeText(wallet.address).then(() => pushToast({ id: `copied:${Date.now()}`, title: t("copied"), body: shortMint(wallet.address), tone: "good", kind: "info", silent: true }))} className="flex items-center gap-2 border border-border bg-secondary px-3 py-2.5 text-left text-xs transition-colors hover:border-primary/50">
          <span className="min-w-0 flex-1 break-all">{wallet.address}</span>
          <Copy className="size-4 shrink-0" aria-label={t("copy")} />
        </button>
      </div>

      {holdings && (
        <dl className="grid grid-cols-2 gap-px border border-border bg-border text-sm">
          <div className="bg-secondary px-3 py-2.5"><dt className="text-xs text-muted-foreground">USDC</dt><dd className="font-bold">{money(holdings.usdc, "USD")}</dd></div>
          <div className="bg-secondary px-3 py-2.5"><dt className="text-xs text-muted-foreground">{t("sol")}</dt><dd className="font-bold">{holdings.sol.toFixed(4)} SOL</dd></div>
          {holdings.tokens.map((x) => (
            <div key={x.mint} className="bg-secondary px-3 py-2.5"><dt className="text-xs text-muted-foreground">{symbol(x.mint)}</dt><dd className="font-bold">{x.amount.toLocaleString()}</dd></div>
          ))}
        </dl>
      )}
      {holdings && holdings.sol < minSol && <p className="text-xs text-destructive">{t("needSol", { min: minSol })}</p>}

      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-bold">{wallet.stopped ? t("stopped") : t("trading")}</span>
        <Toggle on={!wallet.stopped} onChange={(on) => void send("stop", "PATCH", { stopped: !on })} label={t("trading")} disabled={busy !== null} />
      </div>

      {limits && (
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void send("limits", "PATCH", { maxOrderUsd: Number(limits.order), maxDayUsd: Number(limits.day) }, t("saved")); }}>
          <label className="flex min-w-0 flex-1 flex-col gap-1.5 text-sm font-bold">{t("perOrder")}<Input type="number" min={1} value={limits.order} onChange={(e) => setLimits({ ...limits, order: e.target.value })} className="h-11 rounded-none" /></label>
          <label className="flex min-w-0 flex-1 flex-col gap-1.5 text-sm font-bold">{t("perDay")}<Input type="number" min={1} value={limits.day} onChange={(e) => setLimits({ ...limits, day: e.target.value })} className="h-11 rounded-none" /></label>
          <button type="submit" disabled={busy !== null} className={cn(link, "h-11")}>{t("save")}</button>
        </form>
      )}

      {own.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="text-sm font-bold">{t("withdrawTo")}</span>
          {own.map((a) => (
            <button key={a} type="button" role="radio" aria-checked={a === destination} onClick={() => setTo(a)} className={cn("flex items-center gap-2 border px-3 py-2 text-left text-xs transition-colors", a === destination ? "border-primary bg-primary/10" : "border-border hover:border-primary/50")}>
              <WalletAvatar address={a} size={20} />
              <span>{shortMint(a)}</span>
            </button>
          ))}
          <div className="flex flex-wrap gap-4">
            <button type="button" className={link} disabled={busy !== null || !(holdings && holdings.usdc > 0)} onClick={() => void send("usdc", "POST", { action: "withdraw", asset: "usdc", to: destination }, t("withdrawn"))}>{t("withdrawUsdc")}</button>
            <button type="button" className={link} disabled={busy !== null || !(holdings && holdings.sol > 0)} onClick={() => void send("sol", "POST", { action: "withdraw", asset: "sol", to: destination }, t("withdrawn"))}>{t("withdrawSol")}</button>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-bold">{t("activity")}</span>
        {trades.length === 0 && <p className="text-sm text-muted-foreground">{t("none")}</p>}
        {trades.map((x) => (
          <div key={x.id} className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-border py-1.5 text-xs">
            <span className="font-bold">{t(`kind.${x.kind}`)} {x.symbol}{x.usd > 0 && <> · {money(x.usd, "USD")}</>}</span>
            <span className={cn("text-muted-foreground", x.status === "failed" && "text-destructive")}>
              {t(`status.${x.status}`)}{x.feeSol !== null && <> · {t("fee", { sol: x.feeSol })}</>}
              {x.signature && <> · <a href={`https://solscan.io/tx/${x.signature}`} target="_blank" rel="noreferrer" className="text-primary underline-offset-4 hover:underline">{t("view")}</a></>}
            </span>
            {x.error && <span className="w-full text-destructive">{x.error}</span>}
          </div>
        ))}
      </div>
    </>
  );
}
