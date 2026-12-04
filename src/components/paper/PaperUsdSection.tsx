"use client";

import { DollarSign, RotateCcw, Wallet } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { EmptyState, Section } from "@/components/kit/kit";
import { Modal } from "@/components/kit/Modal";
import { MarkLoader } from "@/components/MarkLoader";
import { PositionRows } from "@/components/PositionRows";
import { useFigure } from "@/components/SettingsProvider";
import { Skeleton } from "@/components/ui/skeleton";
import { TestSolDialog } from "@/components/paper/TestSolDialog";
import { usePaperAccount } from "@/components/paper/usePaperAccount";
import { waitForChange } from "@/lib/paper/account";
import { STARTING_BALANCE_USD } from "@/lib/paper/book.ts";
import { paperTokenHref } from "@/lib/paper/link.ts";
import { paperError } from "@/lib/paper/messages.ts";
import { paperPositions, type PaperAccountView } from "@/lib/paper/positions.ts";
import { LAMPORTS_PER_SOL } from "@/lib/paper/program.ts";
import { PAPER_CHAIN, buildInitAccountTx, buildResetTx } from "@/lib/paper/tx";
import { BATCH_MAX, type TokenBrief } from "@/lib/tokens/batch.ts";
import type { ChainId } from "@/lib/chain/chains.ts";

const START_USD = Number(STARTING_BALANCE_USD) / LAMPORTS_PER_SOL;
const link = "inline-flex h-9 items-center text-sm font-bold underline underline-offset-4 hover:text-primary";

/** Names, pictures and prices of tokens spread over several EVM chains, asked for one chain at a time. */
function useChainBriefs(tokens: { mint: string; chain?: ChainId }[]): Record<string, TokenBrief> {
  const [briefs, setBriefs] = useState<Record<string, TokenBrief>>({});
  const key = tokens.map((t) => `${t.chain}:${t.mint}`).join(",");
  useEffect(() => {
    const byChain = new Map<string, string[]>();
    for (const pair of key.split(",").filter(Boolean)) {
      const [chain, mint] = pair.split(":");
      if (chain && chain !== "undefined") byChain.set(chain, [...new Set([...(byChain.get(chain) ?? []), mint])]);
    }
    let alive = true;
    void (async () => {
      for (const [chain, mints] of byChain) {
        for (let i = 0; i < mints.length; i += BATCH_MAX) {
          try {
            const res = await fetch(`/api/tokens/batch?mints=${mints.slice(i, i + BATCH_MAX).join(",")}&chain=${chain}`);
            if (!res.ok) continue;
            const j = (await res.json()) as { tokens: Record<string, TokenBrief> };
            if (alive) setBriefs((prev) => ({ ...prev, ...j.tokens }));
          } catch {
            /* shown by address until the next read */
          }
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [key]);
  return briefs;
}

/**
 * The wallet's pUSD account on the Paper screen: practice dollars for tokens on the EVM chains, beside the paper SOL account above. Before it is opened, what it is and the
 * button that opens it; after, its balance and result, its open positions (each opens that token's paper page, where it is traded) and a way to start over.
 */
export function PaperUsdSection({ now }: { now: number }) {
  const p = usePaperAccount("usd");
  const { signer, account, lowFee, fee, needed, refresh } = p;
  const figure = useFigure();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [sol, setSol] = useState<"open" | "reset" | null>(null);

  const lots = useMemo(() => account?.lots ?? [], [account]);
  const briefs = useChainBriefs(lots);
  const chainOfMint = useMemo(() => new Map(lots.map((l) => [l.mint, l.chain ?? "ethereum"])), [lots]);
  const positions = useMemo(() => paperPositions(lots, (m) => (briefs[m]?.priceUsd && briefs[m].priceUsd! > 0 ? briefs[m].priceUsd! : null), "USD"), [lots, briefs]);

  const balance = account ? Number(account.balanceLamports) / LAMPORTS_PER_SOL : 0;
  const inPositions = positions.reduce((n, x) => n + (x.value ?? 0), 0);
  const pricing = lots.length > 0 && !lots.some((l) => briefs[l.mint]);
  const result = balance + inPositions - START_USD;

  const send = useCallback(
    async (build: (trader: string) => Promise<Uint8Array>, changed: (a: PaperAccountView | null) => boolean) => {
      if (!signer) return;
      setBusy(true);
      setError(null);
      try {
        await signer.signAndSendTransaction(await build(signer.address), { chain: PAPER_CHAIN });
        const next = await waitForChange(signer.address, changed, 30, "usd");
        await refresh(next);
        if (changed(next)) setResetting(false);
        else setError("It was sent, but your account hasn't updated yet. Check again in a moment.");
      } catch (e) {
        setError(paperError(e));
      } finally {
        setBusy(false);
      }
    },
    [signer, refresh],
  );

  if (!signer) return null;
  if (p.reading) return <Skeleton className="h-40 w-full" role="status" aria-label="Reading your pUSD account" />;
  if (p.failed) return null;

  const open = () => void send((t) => buildInitAccountTx(t, "usd"), (a) => a !== null);
  const reset = () => void send((t) => buildResetTx(t, "usd"), (a) => (a?.resetCount ?? 0) > (account?.resetCount ?? 0));
  const run = (next: "open" | "reset") => (next === "open" ? open() : setResetting(true));
  const ask = (next: "open" | "reset") => (lowFee ? setSol(next) : run(next));
  const solDialog = (
    <TestSolDialog
      open={sol !== null}
      onClose={() => setSol(null)}
      signer={signer}
      balance={fee}
      needed={needed}
      opening={!account}
      continueLabel={sol === "reset" ? "Reset account" : "Open pUSD account"}
      onContinue={() => {
        const next = sol;
        setSol(null);
        if (next) run(next);
      }}
      onGot={p.again}
    />
  );

  if (!account) {
    return (
      <Section title="pUSD" icon={DollarSign}>
        <EmptyState
          icon={DollarSign}
          title="Practice with tokens on EVM chains"
          action={
            <div className="flex flex-col items-center gap-2">
              <button type="button" onClick={() => ask("open")} disabled={busy} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold disabled:opacity-50">
                {busy ? <MarkLoader className="size-4" /> : <Wallet className="size-4" aria-hidden />} {busy ? "Waiting for your wallet" : "Open pUSD account"}
              </button>
              {error && <p role="alert" className="max-w-sm text-xs font-bold text-destructive">{error}</p>}
            </div>
          }
        >
          Tokens on EVM chains are paper traded in pUSD, practice dollars. You start with {START_USD.toLocaleString("en-US")} pUSD, kept apart from your paper SOL.
        </EmptyState>
        {solDialog}
      </Section>
    );
  }

  const stat = (label: string, value: React.ReactNode, tone?: "good" | "bad") => (
    <div className="flex flex-col gap-1 px-4 py-3.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={tone === "good" ? "font-heading text-xl font-bold tabular-nums text-primary" : tone === "bad" ? "font-heading text-xl font-bold tabular-nums text-destructive" : "font-heading text-xl font-bold tabular-nums"}>{value}</dd>
    </div>
  );

  return (
    <Section
      title="pUSD"
      icon={DollarSign}
      action={
        account.tradeCount > 0n ? (
          <button type="button" onClick={() => ask("reset")} className="inline-flex h-9 items-center gap-2 text-sm font-bold text-destructive underline-offset-4 hover:underline">
            <RotateCcw className="size-4" aria-hidden /> Reset
          </button>
        ) : undefined
      }
    >
      <dl className="grid grid-cols-3 divide-x divide-border/60 border-b border-border/60">
        {stat("Balance", figure(balance, "USD").main)}
        {stat("Positions", pricing ? <Skeleton className="h-7 w-20" /> : figure(inPositions, "USD").main)}
        {stat("P&L", pricing ? <Skeleton className="h-7 w-20" /> : `${result > 0.005 ? "+" : ""}${figure(result, "USD").main}`, result > 0.005 ? "good" : result < -0.005 ? "bad" : undefined)}
      </dl>
      {positions.length === 0 ? (
        <p className="px-4 py-4 text-sm text-muted-foreground text-pretty">Open a token&apos;s page on an EVM chain and choose Paper trade to buy it with pUSD.</p>
      ) : (
        <div className="px-4">
          <PositionRows positions={positions} now={now} briefs={briefs} hrefFor={(m) => paperTokenHref(m, undefined, chainOfMint.get(m))} />
        </div>
      )}

      {solDialog}
      <Modal open={resetting} onClose={() => !busy && setResetting(false)} title="Reset your pUSD account" className="sm:max-w-md">
        <div className="flex flex-col gap-4">
          <p className="text-sm leading-relaxed text-muted-foreground">This closes every pUSD position without selling it, and gives you {START_USD.toLocaleString("en-US")} pUSD again. Your paper SOL is not touched. It cannot be undone.</p>
          {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
          <div className="flex flex-wrap items-center justify-end gap-3">
            <button type="button" onClick={() => setResetting(false)} disabled={busy} className={link}>Cancel</button>
            <button type="button" onClick={reset} disabled={busy} className="inline-flex h-11 items-center gap-2 border border-destructive bg-destructive px-6 text-sm font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-50">
              {busy ? <MarkLoader className="size-4" /> : <RotateCcw className="size-4" aria-hidden />} {busy ? "Waiting for your wallet" : "Reset account"}
            </button>
          </div>
        </div>
      </Modal>
    </Section>
  );
}
