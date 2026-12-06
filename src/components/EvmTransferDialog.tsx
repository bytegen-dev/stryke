"use client";

import { Check, ChevronDown, ExternalLink, Wallet } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { formatUnits } from "viem";
import { Modal } from "@/components/kit/Modal";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { MarkLoader } from "@/components/MarkLoader";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { fmtAmount } from "@/components/TradeDialog";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useTokenBriefs } from "@/components/useTokenBriefs";
import { chainOf, txUrl, type ChainId } from "@/lib/chain/chains.ts";
import { shortMint } from "@/lib/format.ts";
import { cn } from "@/lib/utils";
import { EvmCancelled, findEvmWallets, injectedSigner, nativeBalance, toUnits, tokenBalanceOf, transferTx } from "@/lib/wallet/evm.ts";

/** One thing the wallet can send: its own coin (no address), or a token. */
interface Asset {
  token: string | null;
  symbol: string;
}

/**
 * Sending from one of the person's own wallets on an EVM chain: its coin, its stablecoins, or a token it holds, to an address (or another wallet they watch on the same
 * chain). Only on the wallet's own chain, which is named throughout so nothing goes out on the wrong network. The wallet shows the transfer and asks for approval.
 */
export function EvmTransferDialog({ open, onClose, from, chain: chainId, held, saved }: { open: boolean; onClose: () => void; from: string; chain: ChainId; held: string[]; saved: { wallet: string; label: string }[] }) {
  const chain = chainOf(chainId);
  const t = useTranslations("send");
  const ts = useTranslations("swap");
  const cm = useTranslations("common");
  const { evmSignerFor, adoptEvm } = useSigningWallet();
  const signer = useMemo(() => evmSignerFor(from), [from, evmSignerFor]);
  const briefs = useTokenBriefs(held, chainId);
  const assets: Asset[] = [
    { token: null, symbol: chain.native.symbol },
    ...chain.stables.map((s) => ({ token: s.address, symbol: s.symbol })),
    ...held.filter((m) => !chain.stables.some((s) => s.address.toLowerCase() === m.toLowerCase())).map((m) => ({ token: m, symbol: briefs[m]?.symbol || shortMint(m) })),
  ];
  const [asset, setAsset] = useState<Asset>(assets[0]);
  const [menu, setMenu] = useState(false);
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [have, setHave] = useState<{ balance: number; decimals: number; raw: bigint | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    const id = setTimeout(() => alive && setHave(null), 0);
    void (asset.token ? tokenBalanceOf(chain.id, asset.token, from).then((t) => ({ balance: t.balance, decimals: t.decimals, raw: t.raw })) : nativeBalance(chain, from).then((b) => ({ balance: b, decimals: 18, raw: null })))
      .then((h) => alive && setHave(h))
      .catch(() => alive && setError(ts("balanceFailed")));
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [open, asset.token, chain, from, ts]);

  const raw = have ? toUnits(amount, have.decimals) : null;
  const validTo = chain.isAddress(to.trim()) && to.trim().toLowerCase() !== from.toLowerCase();
  const tooMuch = have !== null && Number(amount) > have.balance;
  const canSend = Boolean(signer && raw !== null && validTo && !tooMuch && !busy && chain.evmChainId);

  async function send() {
    if (!signer || raw === null || !chain.evmChainId) return;
    setBusy(true);
    setError(null);
    try {
      setDone(await signer.sendTransaction(transferTx(chain.evmChainId, asset.token, to.trim(), raw)));
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      setError(e instanceof EvmCancelled || /reject|declin|denied|cancel|closed/i.test(m) ? ts("declined") : m && m.length < 160 ? m : t("failed"));
    } finally {
      setBusy(false);
    }
  }

  async function connect() {
    setError(null);
    for (const w of await findEvmWallets()) {
      const accounts = ((await w.provider.request({ method: "eth_requestAccounts" }).catch(() => [])) as string[]) ?? [];
      const match = accounts.find((a) => a.toLowerCase() === from.toLowerCase());
      if (match) return adoptEvm(injectedSigner(w.provider, match));
    }
    setError(ts("noAccountOpen", { address: shortMint(from) }));
  }

  const doneUrl = done ? txUrl(chain, done) : null;
  return (
    <Modal open={open} onClose={onClose} title={done ? t("sent") : t("titleOn", { chain: chain.label })} className="sm:max-w-md">
      {done ? (
        <div className="flex flex-col gap-4">
          <p className="flex items-center gap-2 text-sm font-bold"><Check className="size-4 text-primary" aria-hidden /> {ts("approved")}</p>
          {doneUrl && (
            <a href={doneUrl} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit items-center gap-1.5 text-sm font-bold text-primary underline underline-offset-4">
              {ts("seeOn", { site: new URL(doneUrl).hostname.replace(/^www\./, "") })} <ExternalLink className="size-4" aria-hidden />
            </a>
          )}
          <div className="flex justify-end">
            <button type="button" onClick={onClose} className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold">{cm("done")}</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-sm leading-relaxed text-muted-foreground">From {shortMint(from)}, on {chain.label} only. Check the address: what is sent to a wrong one can&apos;t be brought back.</p>
          {!signer && (
            <button type="button" onClick={() => void connect()} className="flex h-10 w-fit items-center gap-2 border border-border px-3 text-sm font-bold transition-colors hover:border-primary/50">
              <Wallet className="size-4" aria-hidden /> {ts("connectWallet")}
            </button>
          )}

          <div className="flex flex-col gap-2">
            <span className="text-sm font-bold">{t("whatToSend")}</span>
            <Popover open={menu} onOpenChange={setMenu}>
              <PopoverTrigger asChild>
                <button type="button" aria-haspopup="listbox" aria-expanded={menu} className="flex h-10 w-full items-center justify-between gap-2 border border-input px-3 text-sm font-bold transition-colors hover:border-primary">
                  {asset.symbol}
                  <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", menu && "rotate-180")} aria-hidden />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="max-h-72 w-[var(--radix-popover-trigger-width)] gap-0 overflow-y-auto rounded-none border border-border bg-popover p-1 shadow-none ring-0">
                <div role="listbox" aria-label={t("whatToSend")}>
                  {assets.map((a) => (
                    <button key={a.token ?? "native"} type="button" role="option" aria-selected={a.token === asset.token} onClick={() => { setAsset(a); setAmount(""); setMenu(false); }} className={cn("flex h-10 w-full items-center justify-between gap-2 px-2.5 text-left text-sm font-bold transition-colors hover:bg-secondary", a.token === asset.token && "bg-secondary")}>
                      <span className="truncate">{a.symbol}</span>
                      {a.token && <span className="shrink-0 text-xs font-normal text-muted-foreground">{shortMint(a.token)}</span>}
                    </button>
                  ))}
                </div>
              </PopoverContent>
            </Popover>
          </div>

          <label className="flex flex-col gap-2">
            <span className="flex items-baseline justify-between gap-3 text-sm font-bold">
              {cm("amount")}
              <span className="text-xs font-normal text-muted-foreground">{have === null ? ts("readingBalance") : ts("youHave", { amount: `${fmtAmount(have.balance)} ${asset.symbol}` })}</span>
            </span>
            <div className="flex h-11">
              <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" aria-label={cm("amount")} className="h-full min-w-0 flex-1 rounded-none px-3 text-right text-sm tabular-nums" />
              <button type="button" disabled={!have} onClick={() => have && setAmount(have.raw !== null ? formatUnits(have.raw, have.decimals) : String(Math.max(0, Math.floor((have.balance - (chain.id === "ethereum" ? 0.003 : 0.0005)) * 1e6) / 1e6)))} className="border border-l-0 border-input px-3 text-xs font-bold text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50">
                {cm("max")}
              </button>
            </div>
            {tooMuch && <span role="alert" className="text-xs font-bold text-destructive">{ts("tooMuch")}</span>}
          </label>

          <label className="flex flex-col gap-2">
            <span className="text-sm font-bold">{t("to")}</span>
            <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder={t("addressPlaceholder", { chain: chain.label })} aria-label={t("recipient")} className="h-11 rounded-none px-3 text-sm" />
            {to.trim() && !validTo && <span role="alert" className="text-xs font-bold text-destructive">{to.trim().toLowerCase() === from.toLowerCase() ? t("sameWallet") : t("notChainAddress", { chain: chain.label })}</span>}
          </label>
          {saved.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {saved.map((w) => (
                <button key={w.wallet} type="button" onClick={() => setTo(w.wallet)} className={cn("inline-flex h-8 items-center gap-2 border px-2.5 text-xs font-bold transition-colors hover:border-primary/50", to.toLowerCase() === w.wallet.toLowerCase() ? "border-primary text-primary" : "border-border")}>
                  <WalletAvatar address={w.wallet} size={16} /> {w.label}
                </button>
              ))}
            </div>
          )}

          {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            <button type="button" onClick={onClose} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">{cm("cancel")}</button>
            <button type="button" onClick={() => void send()} disabled={!canSend} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold disabled:opacity-50">
              {busy && <MarkLoader className="size-4" />} {busy ? ts("waitingWallet") : t("send")}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
