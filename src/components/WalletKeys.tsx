"use client";

import { useCreateWallet as useCreateEvmWallet, useExportWallet as useExportEvmWallet, usePrivy } from "@privy-io/react-auth";
import { useCreateWallet, useExportWallet, useImportWallet } from "@privy-io/react-auth/solana";
import { Download, KeyRound, Plus, ShieldCheck, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Pill, Section } from "@/components/kit/kit";
import { Modal } from "@/components/kit/Modal";
import { ChainIcon } from "@/components/kit/ChainIcon";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { MarkLoader } from "@/components/MarkLoader";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { Input } from "@/components/ui/input";
import { shortMint } from "@/lib/format.ts";
import { cn } from "@/lib/utils";
import { rememberOwnWallet } from "@/lib/ownWallets.ts";
import { cleanWalletName, isDefaultName, MAX_NAME_LENGTH, privyWalletName, REPLAY_WALLET_NAME } from "@/lib/watch/name.ts";
import { addressUrl, chainOf, type ChainId } from "@/lib/chain/chains.ts";
import { Hint } from "@/components/Hint";
import { NetworkHyperEvm } from "@web3icons/react";
import { markKeySaved, markKeyUnsaved, useUnsavedKeys } from "@/lib/unsavedKeys.ts";
import { toBase64 } from "@/lib/wallet/standard.ts";

const link = "inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary";

/** Privy's errors when the person closes its window: nothing went wrong, so nothing is shown. */
const closed = (e: unknown) => e instanceof Error && /exit|closed|cancel/i.test(e.message);

/**
 * The wallets Privy holds for an email or Google login, and their private keys. A new wallet can be made here; its key is then shown at once and the person is asked to save
 * it, and until they say they have, the wallet is marked "Key not saved" with the way to do it. Export opens Privy's own window, on Privy's domain, where the person copies the key: this page
 * never sees it. Import takes the private key of a Solana wallet the person already has; Privy encrypts it in the browser before it leaves, and it is not kept here. An
 * imported wallet signs like the Stryke wallet and is watched straight away, once it has signed the watch message. Mounted only inside PrivyProvider, for a Privy login.
 */
export function WalletKeys() {
  const { replayAddress, otherSigners, signerFor } = useSigningWallet();
  const { exportWallet } = useExportWallet();
  const { importWallet } = useImportWallet();
  const { createWallet } = useCreateWallet();
  const { createWallet: createEvmWallet } = useCreateEvmWallet();
  const { exportWallet: exportEvmWallet } = useExportEvmWallet();
  /** Which kind of wallet the new-wallet dialog makes: Solana, or EVM (one address for Ethereum, Base, BNB Chain, Arbitrum and the rest). */
  const [kind, setKind] = useState<"solana" | "evm">("solana");
  const { user } = usePrivy();
  const unsaved = useUnsavedKeys();
  const [creating, setCreating] = useState(false);
  /** The wallet whose key is being saved, in the backup dialog. */
  const [backup, setBackup] = useState<{ address: string; evm: boolean } | null>(null);
  const [shown, setShown] = useState(false);
  /** Privy's key window is open over the dialog: a click on its backdrop or Escape is meant for Privy, not for closing this dialog. */
  const [revealing, setRevealing] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  /** What each wallet is called on the Wallets screen, once read. */
  const [names, setNames] = useState<Record<string, string>>({});
  /** The watch behind each watched wallet, so a new name is saved on it. */
  const [watchIds, setWatchIds] = useState<Record<string, string>>({});
  /** Names given here to wallets that are not watched, kept in this browser (a watch is where a name is kept on the account). */
  const [localNames, setLocalNames] = useState<Record<string, string>>(readLocalNames);
  /** The wallet whose name is being edited, and what is typed. */
  const [renaming, setRenaming] = useState<{ address: string; draft: string } | null>(null);
  const [importing, setImporting] = useState(false);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // The latest lookup: a wallet just imported is listed by Privy a moment later, and the watch step waits for it here.
  const signers = useRef(signerFor);
  useEffect(() => {
    signers.current = signerFor;
  });

  // "/account?highlight=wallets" (from the Add a wallet dialog) scrolls to this box and lights it for a few seconds.
  const [lit, setLit] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("highlight") !== "wallets") return;
    window.history.replaceState(null, "", window.location.pathname);
    const start = setTimeout(() => {
      document.getElementById("stryke-wallets")?.scrollIntoView({ block: "center", behavior: "smooth" });
      setLit(true);
    }, 250);
    const stop = setTimeout(() => setLit(false), 3600);
    return () => {
      clearTimeout(start);
      clearTimeout(stop);
    };
  }, []);

  const readNames = () =>
    fetch("/api/watch", { cache: "no-store" })
      .then((r) => r.json())
      .then((j: { watches?: { id: string; name?: string; wallet: string }[] }) => {
        setNames(Object.fromEntries((j.watches ?? []).filter((w) => w.name).map((w) => [w.wallet, w.name!])));
        setWatchIds(Object.fromEntries((j.watches ?? []).map((w) => [w.wallet, w.id])));
      })
      .catch(() => {});
  useEffect(() => {
    void readNames();
  }, []);

  // The login's EVM wallets that Privy keeps. They are watched by address on EVM chains; Replay does not sign with them.
  const evm = (user?.linkedAccounts ?? []).filter((a) => a.type === "wallet" && a.chainType === "ethereum" && (a.walletClientType === "privy" || a.walletClientType === "privy-v2")).map((a) => (a as { address: string }).address);
  const importedSet = new Set((user?.linkedAccounts ?? []).filter((a) => a.type === "wallet" && (a as { imported?: boolean }).imported).map((a) => (a as { address: string }).address));
  // A wallet is called what the person named it on the Wallets screen; otherwise by its kind and place: the Stryke wallet, then My SOL wallet, My SOL wallet 2, and My EVM
  // wallet, My EVM wallet 2. The place is the order Privy lists them in, which does not change, so a name is the same on every device and whether or not it is watched.
  const chosenName = (address: string, fallback: string) => (names[address] && !isDefaultName(names[address]) ? names[address] : localNames[address] || fallback);

  /** Saves a wallet's new name: on its watch when it is watched, otherwise in this browser. An empty name puts back the one it had. */
  async function saveName(address: string, draft: string) {
    setRenaming(null);
    const name = cleanWalletName(draft);
    const current = wallets.find((w) => w.address === address)?.name;
    if (!name || name === current) return;
    const id = watchIds[address];
    if (id) {
      setNames((n) => ({ ...n, [address]: name }));
      const res = await fetch("/api/watch/rename", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, name }) }).catch(() => null);
      if (!res?.ok) setNotice("That name didn't save. Try again.");
      void readNames();
    } else {
      const next = { ...localNames, [address]: name };
      setLocalNames(next);
      writeLocalNames(next);
    }
  }
  const wallets = [
    ...(replayAddress ? [{ address: replayAddress, evm: false, imported: false, name: chosenName(replayAddress, REPLAY_WALLET_NAME) }] : []),
    ...otherSigners.map((s, i) => ({ address: s.address, evm: false, imported: importedSet.has(s.address), name: chosenName(s.address, privyWalletName("SOL", i + 1)) })),
    ...evm.map((address, i) => ({ address, evm: true, imported: false, name: chosenName(address, privyWalletName("EVM", i + 1)) })),
  ].map((w) => ({ ...w, unsaved: unsaved.includes(w.address) }));
  const nameOf = (address: string, evmWallet: boolean) => wallets.find((w) => w.address === address)?.name ?? privyWalletName(evmWallet ? "EVM" : "SOL", (evmWallet ? evm.length : otherSigners.length) + 1);

  function openBackup(address: string, evm: boolean) {
    setShown(false);
    setConfirmed(false);
    setError(null);
    setBackup({ address, evm });
  }

  async function showKey() {
    if (!backup) return;
    // The key is on screen once Privy's window opens, so the checkbox is ready then (Privy does not always say when its window closes). It waits a moment, so it is not seen
    // turning on before Privy's window has come up over it.
    setRevealing(true);
    setTimeout(() => setShown(true), 1200);
    try {
      await (backup.evm ? exportEvmWallet : exportWallet)({ address: backup.address });
    } catch (e) {
      if (!closed(e)) setError("Privy couldn't open your key. Try again in a moment.");
    } finally {
      setRevealing(false);
    }
  }

  async function create() {
    setBusy(true);
    setError(null);
    const isEvm = kind === "evm";
    let address: string;
    try {
      // Privy makes the first EVM wallet plainly and any after it as additional ones; Solana always has the Stryke wallet first.
      address = isEvm ? (await createEvmWallet(evm.length ? { createAdditional: true } : undefined)).address : (await createWallet({ createAdditional: true })).wallet.address;
    } catch (e) {
      setBusy(false);
      if (!closed(e)) setError("The wallet couldn't be created. Try again in a moment.");
      return;
    }
    markKeyUnsaved(address);
    rememberOwnWallet(address);
    // Named now, before Privy lists it: it is the next of its kind.
    const name = privyWalletName(isEvm ? "EVM" : "SOL", (isEvm ? evm.length : otherSigners.length) + 1);
    if (isEvm) await watchEvm(address, name);
    else await watch(address, name);
    void readNames();
    setBusy(false);
    setCreating(false);
    openBackup(address, isEvm);
  }

  async function exportKey(address: string, evm: boolean) {
    setNotice(null);
    try {
      await (evm ? exportEvmWallet : exportWallet)({ address });
    } catch (e) {
      if (!closed(e)) setNotice("Privy couldn't open your key. Try again in a moment.");
    }
  }

  async function submit() {
    const privateKey = key.trim();
    setKey("");
    if (!privateKey) return;
    setBusy(true);
    setError(null);
    let address: string;
    try {
      address = (await importWallet({ privateKey })).address;
    } catch (e) {
      setBusy(false);
      if (closed(e)) return;
      const already = e instanceof Error && /already/i.test(e.message);
      setError(already ? "That wallet is already on your account." : "That key couldn't be imported. Check it is a Solana private key, then try again.");
      return;
    }
    rememberOwnWallet(address);
    const watched = await watch(address, privyWalletName("SOL", otherSigners.length + 1));
    void readNames();
    setBusy(false);
    setImporting(false);
    setNotice(watched ? "Wallet imported. It is on your Wallets screen and can sign trades." : "Wallet imported, but it isn't watched yet. Add it from the Wallets screen.");
  }

  /** Watches a new EVM wallet on Ethereum by its address, under the name it was given. Replay only reads it, so nothing is signed. */
  async function watchEvm(address: string, name: string): Promise<boolean> {
    try {
      const res = await fetch("/api/watch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: address, chain: "ethereum", name }) });
      return res.ok;
    } catch {
      return false;
    }
  }

  /** Watches a wallet just made or imported, as one you connect is: it signs the watch message, under the name it was given. True when it is watched. */
  async function watch(address: string, name: string): Promise<boolean> {
    try {
      let signer = signers.current(address);
      for (let i = 0; !signer && i < 40; i++) {
        await new Promise((r) => setTimeout(r, 250));
        signer = signers.current(address);
      }
      if (!signer?.signMessage) return false;
      const list = (await (await fetch("/api/watch", { cache: "no-store" })).json().catch(() => null)) as { watches?: { name?: string; wallet: string }[] } | null;
      const watches = list?.watches ?? [];
      if (watches.some((w) => w.wallet === address)) return true;
      const challenge = await fetch("/api/auth/challenge", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address, purpose: "watch" }) });
      const { message } = ((await challenge.json().catch(() => ({}))) as { message?: string });
      if (!challenge.ok || !message) return false;
      const signature = toBase64(await signer.signMessage(new TextEncoder().encode(message)));
      const res = await fetch("/api/watch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message, signature, name }) });
      return res.ok;
    } catch {
      return false;
    }
  }

  return (
    <Section
      id="stryke-wallets"
      title="Stryke wallets"
      icon={KeyRound}
      className={cn("transition-[box-shadow,border-color] duration-700", lit && "border-primary shadow-[0_0_0_3px_color-mix(in_srgb,var(--primary)_35%,transparent)]")}
      action={
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => { setError(null); setImporting(true); }} className="inline-flex h-9 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">
            Import
          </button>
          <button type="button" onClick={() => { setError(null); setCreating(true); }} className="cut-btn inline-flex h-9 items-center gap-2 px-4 text-sm font-bold">
            <Plus className="size-4" aria-hidden /> New wallet
          </button>
        </div>
      }
    >
      <ul className="flex flex-col divide-y divide-border/60">
        {wallets.length === 0 && <li className="p-4 text-sm text-muted-foreground">Your wallet is being set up. It appears here in a moment.</li>}
        {wallets.map((w) => (
          <li key={w.address} className="flex items-center justify-between gap-4 px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <WalletAvatar address={w.address} size={32} />
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm font-bold">
                  {renaming?.address === w.address ? (
                    <input
                      autoFocus
                      value={renaming.draft}
                      maxLength={MAX_NAME_LENGTH}
                      aria-label="Wallet name"
                      onChange={(e) => setRenaming({ address: w.address, draft: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void saveName(w.address, renaming.draft);
                        if (e.key === "Escape") setRenaming(null);
                      }}
                      onBlur={() => void saveName(w.address, renaming.draft)}
                      className="h-7 w-44 min-w-0 border border-primary bg-background px-2 text-sm font-bold outline-none"
                    />
                  ) : (
                    <button type="button" onClick={() => setRenaming({ address: w.address, draft: w.name })} aria-label={`Rename ${w.name}`} className="truncate text-left underline-offset-4 hover:underline">
                      {w.name}
                    </button>
                  )}
                  {w.imported && <Pill tone="muted">Imported</Pill>}
                  {w.unsaved && <Pill tone="warn">Key not saved</Pill>}
                </span>
                <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                  {shortMint(w.address)}
                  <ChainLinks address={w.address} evm={w.evm} />
                </span>
              </div>
            </div>
            {w.unsaved ? (
              <button type="button" onClick={() => openBackup(w.address, w.evm)} className="inline-flex h-9 shrink-0 items-center gap-2 text-sm font-bold text-primary underline-offset-4 hover:underline">
                <ShieldCheck className="size-4" aria-hidden /> Save key
              </button>
            ) : (
              <button type="button" onClick={() => void exportKey(w.address, w.evm)} className="inline-flex h-9 shrink-0 items-center gap-2 text-sm font-bold text-primary underline-offset-4 hover:underline">
                <Upload className="size-4" aria-hidden /> Export key
              </button>
            )}
          </li>
        ))}
      </ul>
      <p className="border-t border-border/60 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
        {notice ?? "Export shows a wallet's private key in Privy's own window, so you can use the wallet in Phantom, Solflare or MetaMask. Anyone with the key controls the wallet: keep it to yourself."}
      </p>

      <Modal open={creating} onClose={() => !busy && setCreating(false)} title="Create a new wallet" className="sm:max-w-md">
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Kind of wallet">
            {(["solana", "evm"] as const).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={kind === k} disabled={busy} onClick={() => setKind(k)} className={cn("inline-flex h-10 items-center justify-center gap-2 border text-sm font-bold transition-colors", kind === k ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground")}>
                <ChainIcon chain={k === "solana" ? "solana" : "ethereum"} className="size-4" /> {k === "solana" ? "Solana" : "EVM"}
              </button>
            ))}
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {kind === "solana"
              ? "A new Solana wallet on your account, kept by Privy like your Stryke wallet. It is added to your Wallets screen and can sign trades."
              : "A new EVM wallet on your account, kept by Privy. One address works on Ethereum, Base, BNB Chain and Arbitrum. It is added to your Wallets screen on Ethereum."}
          </p>
          <p className="text-sm leading-relaxed text-muted-foreground">Store its private key somewhere safe and never share it. Anyone who sees the key can take everything in the wallet.</p>
          {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
          <div className="flex flex-wrap items-center justify-end gap-3">
            <button type="button" onClick={() => setCreating(false)} disabled={busy} className={link}>Cancel</button>
            <button type="button" onClick={() => void create()} disabled={busy} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold disabled:opacity-60">
              {busy ? <MarkLoader className="size-4" /> : <Plus className="size-4" aria-hidden />} Create wallet
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={backup !== null} onClose={() => !revealing && setBackup(null)} title="Save your private key" className="sm:max-w-md">
        <div className="flex flex-col gap-4">
          {backup && (
            <div className="flex items-center gap-3 border border-border bg-secondary px-3 py-2.5">
              <WalletAvatar address={backup.address} size={28} />
              <span className="text-sm font-bold">{nameOf(backup.address, backup.evm)}</span>
              <span className="text-xs text-muted-foreground">{shortMint(backup.address)}</span>
            </div>
          )}
          <p className="text-sm leading-relaxed text-muted-foreground">The private key is the only way to use this wallet outside Stryke, or to reach its funds if you lose your login. Copy it into a password manager or write it down, and never share it.</p>
          <button type="button" onClick={() => void showKey()} className="cut-btn inline-flex h-11 w-fit items-center gap-2 px-5 text-sm font-bold">
            <KeyRound className="size-4" aria-hidden /> {shown ? "Show it again" : "Show private key"}
          </button>
          {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
          <label className={`flex items-start gap-2.5 text-sm leading-relaxed ${shown ? "" : "opacity-50"}`}>
            <input type="checkbox" checked={confirmed} disabled={!shown} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-primary" />
            <span>I saved the private key somewhere safe.</span>
          </label>
          <div className="flex flex-wrap items-center justify-end gap-3">
            <button type="button" onClick={() => setBackup(null)} className={link}>Later</button>
            <button
              type="button"
              disabled={!confirmed}
              onClick={() => {
                if (backup) markKeySaved(backup.address);
                setBackup(null);
              }}
              className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold disabled:opacity-60"
            >
              <ShieldCheck className="size-4" aria-hidden /> Done
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={importing} onClose={() => !busy && setImporting(false)} title="Import a wallet" className="sm:max-w-md">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <p className="text-sm leading-relaxed text-muted-foreground">Paste the private key of a Solana wallet you already have, as Phantom or Solflare exports it. Privy encrypts it before it leaves your browser; Stryke never keeps it.</p>
          <label className="flex flex-col gap-2">
            <span className="text-sm font-bold">Private key</span>
            <Input type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" spellCheck={false} autoCorrect="off" autoCapitalize="off" disabled={busy} className="h-11 rounded-none px-3 text-sm" />
          </label>
          {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
          <div className="flex flex-wrap items-center justify-end gap-3">
            <button type="button" onClick={() => setImporting(false)} disabled={busy} className={link}>Cancel</button>
            <button type="submit" disabled={busy || !key.trim()} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold disabled:opacity-60">
              {busy ? <MarkLoader className="size-4" /> : <Download className="size-4" aria-hidden />} Import wallet
            </button>
          </div>
        </form>
      </Modal>
    </Section>
  );
}

/** The EVM chains one address receives on, as the app knows them. */
const EVM_CHAINS: ChainId[] = ["ethereum", "base", "bnb", "arbitrum", "robinhood", "elysium"];

/**
 * The chains a wallet is on, as small marks: Solana for a Solana wallet; for an EVM wallet each EVM chain and Hyperliquid. Each opens the wallet on that chain's explorer, in a new
 * tab; a chain with no public explorer yet is shown but is not a link.
 */
function ChainLinks({ address, evm }: { address: string; evm: boolean }) {
  const links: { key: string; label: string; url: string | null; icon: React.ReactNode }[] = (evm ? EVM_CHAINS : (["solana"] as ChainId[])).map((id) => ({
    key: id,
    label: chainOf(id).label,
    url: addressUrl(chainOf(id), address),
    icon: <ChainIcon chain={id} className="size-4" />,
  }));
  if (evm) links.push({ key: "hyperliquid", label: "Hyperliquid", url: `https://app.hyperliquid.xyz/explorer/address/${address}`, icon: <NetworkHyperEvm variant="branded" className="size-4 shrink-0" /> });
  return (
    <span className="flex items-center gap-1.5">
      {links.map((l) =>
        l.url ? (
          <Hint key={l.key} text={`View on ${l.label}`} className="no-underline">
            <a href={l.url} target="_blank" rel="noopener noreferrer" aria-label={`View on ${l.label}`} className="inline-flex opacity-80 transition-opacity hover:opacity-100">
              {l.icon}
            </a>
          </Hint>
        ) : (
          <Hint key={l.key} text={`${l.label} has no public explorer yet`} className="no-underline">
            <span className="inline-flex opacity-50">{l.icon}</span>
          </Hint>
        ),
      )}
    </span>
  );
}

const NAMES_KEY = "replay.privyWalletNames";

/** The names given in this browser to Privy wallets that are not watched. */
function readLocalNames(): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(NAMES_KEY) ?? "{}");
    return parsed && typeof parsed === "object" ? Object.fromEntries(Object.entries(parsed).filter((e): e is [string, string] => typeof e[1] === "string")) : {};
  } catch {
    return {};
  }
}

function writeLocalNames(names: Record<string, string>): void {
  try {
    localStorage.setItem(NAMES_KEY, JSON.stringify(names));
  } catch {
    // Storage can be blocked; the name then lasts until the page is left.
  }
}
