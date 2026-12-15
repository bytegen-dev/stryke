"use client";

import { DOC_PAGES } from "@/lib/links.ts";
import { Check, Copy, Info } from "lucide-react";
import { useTranslations } from "next-intl";
import { useDemoMode } from "@/components/demo/demoMode";
import { useCallback, useEffect, useState } from "react";
import { AgentLogo } from "@/components/AgentLogo";
import { Toggle } from "@/components/kit/kit";
import { Modal } from "@/components/kit/Modal";
import { Tabs } from "@/components/kit/Tabs";
import { qrCells } from "@/components/DepositDialog";
import { UnitField } from "@/components/WatchPanel";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { MarkLoader } from "@/components/MarkLoader";
import { useMoney } from "@/components/SettingsProvider";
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
    <Modal
      open={agent !== null}
      onClose={onClose}
      title={agent ? t("title", { name: agent.name }) : ""}
      className="sm:max-w-xl"
      header={agent && (
        <div className="flex items-center gap-3">
          <AgentLogo logo={agent.logo} size={36} always />
          <span className="min-w-0 truncate font-heading text-2xl font-medium tracking-tight">{t("title", { name: agent.name })}</span>
        </div>
      )}
    >
      {agent && <Body key={agent.id} agent={agent} />}
    </Modal>
  );
}

function Body({ agent }: { agent: Agent }) {
  const t = useTranslations("agentWallet");
  const tg = useTranslations("guest");
  const demoMode = useDemoMode();
  const cm = useTranslations("common");
  const money = useMoney();
  const [tab, setTab] = useState<"deposit" | "withdraw" | "limits" | "activity">("deposit");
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
    void Promise.resolve().then(load);
  }, [load]);

  const copy = () => void navigator.clipboard.writeText(data?.wallet?.address ?? "").then(() => pushToast({ id: `copied:${Date.now()}`, title: t("copied"), body: shortMint(data?.wallet?.address ?? ""), tone: "good", kind: "info", silent: true }));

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
  const intro = <p className="flex items-start gap-2 text-sm leading-relaxed text-muted-foreground"><Info className="mt-0.5 size-4 shrink-0" aria-hidden />{t("intro", { name: agent.name })}</p>;
  if (!data) return alert || <div className="grid h-32 place-items-center"><MarkLoader className="size-6" /></div>;
  if (demoMode) return <p className="text-sm leading-relaxed text-muted-foreground">{tg("walletNote", { name: agent.name })}</p>;
  if (!data.available) return (
    <p className="text-pretty text-sm leading-relaxed text-muted-foreground">
      {t("unavailable")}{" "}
      <a href={DOC_PAGES.cotraderWallet} target="_blank" rel="noopener noreferrer" className="font-bold text-primary underline underline-offset-4">
        {t("unavailableHelp")}
      </a>
    </p>
  );

  if (!data.wallet) {
    return (
      <>
        {intro}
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
  // With $10 of USDC it gets its own SOL, so only a wallet that can't is short.
  const lowSol = !holdings || (holdings.sol < minSol && holdings.usdc < 10);
  const changed = limits !== null && (Number(limits.order) !== wallet.maxOrderUsd || Number(limits.day) !== wallet.maxDayUsd);
  const qr = qrCells(wallet.address);

  return (
    <>
      {intro}
      {alert}

      <div className="border border-border bg-secondary">
        <div className="flex items-start justify-between gap-3 px-4 py-3.5">
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-xs text-muted-foreground">{t("balance")}</span>
            <span className="font-heading text-3xl font-medium tabular-nums">{money(holdings?.usdc ?? 0, "USD")}</span>
            <span className={cn("text-xs text-muted-foreground", lowSol && "text-destructive")}>{t("feeSol", { sol: (holdings?.sol ?? 0).toFixed(4) })}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2.5">
            <span className="text-xs font-bold">{wallet.stopped ? t("stopped") : t("trading")}</span>
            <Toggle on={!wallet.stopped} onChange={(on) => void send("stop", "PATCH", { stopped: !on })} label={t("trading")} disabled={busy !== null} />
          </div>
        </div>
        {holdings && holdings.tokens.length > 0 && (
          <ul className="border-t border-border">
            {holdings.tokens.map((x) => (
              <li key={x.mint} className="flex justify-between gap-3 border-b border-border px-4 py-2 text-sm last:border-b-0"><span className="font-bold">{symbol(x.mint)}</span><span className="tabular-nums">{x.amount.toLocaleString()}</span></li>
            ))}
          </ul>
        )}
      </div>

      <Tabs label={t("title", { name: agent.name })} value={tab} onChange={setTab} tabs={[{ id: "deposit", label: cm("deposit") }, { id: "withdraw", label: cm("withdraw") }, { id: "limits", label: t("limits") }, { id: "activity", label: t("activity") }]} />

      {tab === "deposit" && (
        <div className="flex flex-col items-center gap-3">
          {qr && (
            <svg viewBox={`-1 -1 ${qr.size + 2} ${qr.size + 2}`} role="img" aria-label={t("qr")} className="size-40" shapeRendering="crispEdges">
              <rect x="-1" y="-1" width={qr.size + 2} height={qr.size + 2} fill="#fff" />
              <path d={qr.path} fill="#000" />
            </svg>
          )}
          <div className="flex w-full">
            <span className="min-w-0 flex-1 break-all border border-r-0 border-input bg-background/60 px-3 py-2.5 text-xs">{wallet.address}</span>
            <button type="button" onClick={copy} aria-label={t("copy")} className="grid w-12 shrink-0 place-items-center border border-input bg-secondary transition-colors hover:text-primary">
              <Copy className="size-4" aria-hidden />
            </button>
          </div>
          <p className="text-center text-xs text-muted-foreground">{t("depositHint")}</p>
        </div>
      )}

      {tab === "withdraw" && (own.length === 0 ? <p className="text-sm text-muted-foreground">{t("noOwn")}</p> : (
        <div className="flex flex-col gap-3">
          <span className="text-sm font-bold">{t("withdrawTo")}</span>
          <div role="radiogroup" aria-label={t("withdrawTo")} className="flex flex-col border border-border">
            {own.map((a) => (
              <button key={a} type="button" role="radio" aria-checked={a === destination} onClick={() => setTo(a)} className={cn("flex items-center gap-2.5 border-b border-border px-3 py-2.5 text-left text-xs transition-colors last:border-b-0", a === destination ? "bg-primary/10" : "hover:bg-secondary")}>
                <WalletAvatar address={a} size={20} />
                <span className="flex-1">{shortMint(a)}</span>
                {a === destination && <Check className="size-4 text-primary" aria-hidden />}
              </button>
            ))}
          </div>
          <button type="button" className="cut-btn cut-btn-solid inline-flex h-11 items-center justify-center gap-2 px-6 text-sm font-bold disabled:opacity-60" disabled={busy !== null || !(holdings && holdings.usdc > 0)} onClick={() => void send("usdc", "POST", { action: "withdraw", asset: "usdc", to: destination }, t("withdrawn"))}>
            {busy === "usdc" && <MarkLoader className="size-4" />} {t("withdrawUsdc")}
          </button>
          <button type="button" className={cn(link, "self-center")} disabled={busy !== null || !(holdings && holdings.sol > 0)} onClick={() => void send("sol", "POST", { action: "withdraw", asset: "sol", to: destination }, t("withdrawn"))}>{t("withdrawSol")}</button>
        </div>
      ))}

      {tab === "limits" && limits && (
        <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void send("limits", "PATCH", { maxOrderUsd: Number(limits.order), maxDayUsd: Number(limits.day) }, t("saved")); }}>
          <div className="flex items-center justify-between gap-3 text-sm font-bold"><span>{t("perOrder")}</span><UnitField label={t("perOrder")} unit="USD" placeholder="10" value={limits.order} onChange={(order) => setLimits({ ...limits, order })} /></div>
          <div className="flex items-center justify-between gap-3 text-sm font-bold"><span>{t("perDay")}</span><UnitField label={t("perDay")} unit="USD" placeholder="50" value={limits.day} onChange={(day) => setLimits({ ...limits, day })} /></div>
          <button type="submit" disabled={busy !== null || !changed} className="cut-btn cut-btn-solid inline-flex h-11 items-center justify-center gap-2 px-6 text-sm font-bold disabled:opacity-60">
            {busy === "limits" && <MarkLoader className="size-4" />} {t("save")}
          </button>
        </form>
      )}

      {tab === "activity" && (
        <ul className="flex flex-col">
          {trades.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">{t("none")}</li>}
          {trades.map((x) => (
            <li key={x.id} className="flex flex-col gap-0.5 border-b border-border py-2.5 last:border-b-0">
              <div className="flex items-baseline justify-between gap-3 text-sm font-bold">
                <span>{t(`kind.${x.kind}`)} {x.symbol}</span>
                {x.usd > 0 && <span className="tabular-nums">{money(x.usd, "USD")}</span>}
              </div>
              <div className="flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground">
                <span className={cn(x.status === "failed" && "text-destructive")}>{t(`status.${x.status}`)}{x.feeSol !== null && <> · {t("fee", { sol: x.feeSol })}</>}</span>
                {x.signature && <a href={`https://solscan.io/tx/${x.signature}`} target="_blank" rel="noreferrer" className="text-primary underline-offset-4 hover:underline">{t("view")}</a>}
              </div>
              {x.error && <span className="text-xs text-destructive">{x.error}</span>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
