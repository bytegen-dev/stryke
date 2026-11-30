"use client";

import { Coins } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { MarkLoader } from "@/components/MarkLoader";
import { devnetSol } from "@/lib/paper/account";
import { paperError } from "@/lib/paper/messages.ts";
import type { WalletSigner } from "@/lib/wallet/standard.ts";

const FAUCET = "https://faucet.solana.com";
const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

type State = "available" | "claimed" | "empty" | "off";

async function json<T>(res: Response, fallback: string): Promise<T> {
  const j = (await res.json().catch(() => null)) as (T & { error?: unknown }) | null;
  if (!res.ok || !j) throw new Error(typeof j?.error === "string" ? j.error : fallback);
  return j;
}

/** Waits (up to `seconds`) for the wallet to hold at least `sol` test SOL. */
async function waitForSol(address: string, sol: number, seconds = 30): Promise<void> {
  const until = Date.now() + seconds * 1000;
  while (Date.now() < until) {
    try {
      if ((await devnetSol(address)) >= sol) return;
    } catch {
      /* tried again */
    }
    await new Promise((r) => setTimeout(r, 1200));
  }
}

/**
 * What to do when the wallet has too little test SOL, and nothing else: it is shown only while that is so. Replay gives each wallet 0.05 test SOL once, from its own vault:
 * the person signs a message to ask for it (nothing is sent, nothing costs anything), and Replay pays the network fee, so a wallet with nothing can ask. Where that is not
 * possible (the wallet already had its share, the vault is empty, or the wallet cannot sign a message) the public faucet is the way, and its limit is said.
 */
export function TestSolCard({ signer, opening, needed, onGot }: { signer: WalletSigner; /** The account is not opened yet, which is what the SOL is for. */ opening: boolean; /** The least the wallet should hold, in SOL. */ needed: number; onGot: () => void }) {
  const [read, setRead] = useState<{ wallet: string; state: State; sol: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [faucet, setFaucet] = useState<"copied" | "opened" | null>(null);
  const wallet = signer.address;

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const j = await json<{ state: State; sol: number }>(await fetch(`/api/paper/claim?wallet=${wallet}`, { cache: "no-store" }), "");
        if (alive) setRead({ wallet, state: j.state, sol: j.sol });
      } catch {
        if (alive) setRead({ wallet, state: "off", sol: 0.05 });
      }
    })();
    return () => {
      alive = false;
    };
  }, [wallet]);

  const state: State | null = read?.wallet === wallet ? read.state : null;
  const sol = read?.sol ?? 0.05;
  const canClaim = state === "available" && typeof signer.signMessage === "function";

  const claim = useCallback(async () => {
    if (!signer.signMessage) return;
    setBusy(true);
    setError(null);
    try {
      const { message } = await json<{ message: string }>(await fetch("/api/auth/challenge", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: wallet, purpose: "claim" }) }), "Couldn't start. Try again.");
      const signature = await signer.signMessage(new TextEncoder().encode(message));
      await json(await fetch("/api/paper/claim", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message, signature: toBase64(signature) }) }), "The test SOL couldn't be sent. Try again.");
      await waitForSol(wallet, needed);
      onGot();
    } catch (e) {
      setError(paperError(e, "The test SOL couldn't be sent. Try again."));
      // Whatever went wrong, the state may have changed (the wallet claimed, or the vault ran out): look again.
      setRead(null);
    } finally {
      setBusy(false);
    }
  }, [signer, wallet, needed, onGot]);

  /** The public faucet signs people in and checks them, so it cannot be asked from here: this copies the address and opens it. */
  const openFaucet = useCallback(async () => {
    let copied = false;
    try {
      await navigator.clipboard.writeText(wallet);
      copied = true;
    } catch {
      /* the clipboard is not available: the address is typed there instead */
    }
    window.open(FAUCET, "_blank", "noopener,noreferrer");
    setFaucet(copied ? "copied" : "opened");
  }, [wallet]);

  const why = state === "claimed" ? `This wallet already had its ${sol} test SOL. ` : state === "empty" ? `The ${sol} test SOL Replay gives out is all taken for now. ` : "";
  const button = "cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 whitespace-nowrap px-6 text-sm font-bold disabled:opacity-50";
  const link = "text-sm font-bold underline underline-offset-4 hover:text-primary";

  return (
    <section aria-label="Get test SOL" className="flex flex-col gap-4 border border-border bg-secondary p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <div className="grid size-10 shrink-0 place-items-center border border-border bg-background/60 text-primary">
          <Coins className="size-5" strokeWidth={1.5} aria-hidden />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="font-heading text-lg font-medium">Get test SOL</h3>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {opening ? `Opening your paper account takes about ${needed} SOL, most of it rent that stays in the account. ` : "You're nearly out of test SOL for network fees. "}
            Test SOL is free and only works on the test network.
          </p>
        </div>
      </div>

      {state === null ? (
        <div className="h-11 w-48 animate-pulse bg-muted" role="status" aria-label="Checking" />
      ) : canClaim ? (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <button type="button" onClick={() => void claim()} disabled={busy} className={button}>
            {busy && <MarkLoader className="size-4" />} {busy ? "Waiting for your wallet" : `Get ${sol} test SOL`}
          </button>
          <button type="button" onClick={() => void openFaucet()} className={link}>Use the public faucet instead</button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <button type="button" onClick={() => void openFaucet()} className={button}>Open the public faucet</button>
        </div>
      )}

      <p className="text-xs leading-relaxed text-muted-foreground">
        {canClaim && `You sign a message to ask for it, and nothing is sent from your wallet. Each wallet can ask once. `}
        {why}
        {faucet === "copied" && "Your wallet address is copied: paste it on the faucet and choose Devnet. "}
        {faucet === "opened" && "Enter your wallet address on the faucet and choose Devnet. "}
        The public faucet gives test SOL up to 2 times every 8 hours.
      </p>
      {error && <p role="alert" className="text-xs font-bold text-destructive">{error}</p>}
    </section>
  );
}
