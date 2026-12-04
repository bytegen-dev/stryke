"use client";

import { Check } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Modal } from "@/components/kit/Modal";
import { MarkLoader } from "@/components/MarkLoader";
import { Button } from "@/components/ui/button";
import { devnetSol } from "@/lib/paper/account";
import { paperError } from "@/lib/paper/messages.ts";
import type { WalletSigner } from "@/lib/wallet/standard.ts";

const FAUCET = "https://faucet.solana.com";
const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

type State = "available" | "claimed" | "empty" | "limit" | "off" | "other";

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

const solid = "cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 whitespace-nowrap px-6 text-sm font-bold disabled:opacity-50";

/**
 * Shown first when something that costs a network fee is asked for and the wallet has too little test SOL. Replay gives each wallet 0.05 test SOL once, from its own vault:
 * the person signs a message to ask for it (nothing is sent, nothing costs anything), and Replay pays the network fee, so a wallet with nothing can ask. Where that is not
 * possible (the wallet already had its share, the vault is empty, or the wallet cannot sign a message) the public faucet is the way, and its limit is said. Once the wallet
 * holds enough, however it got it, the dialog says so and offers to carry on with what was asked.
 */
export function TestSolDialog({ open, onClose, signer, balance, needed, opening, continueLabel, onContinue, onGot }: {
  open: boolean;
  onClose: () => void;
  signer: WalletSigner;
  /** The wallet's test SOL now, in SOL, or null when it could not be read. */
  balance: number | null;
  /** The least the wallet should hold, in SOL. */
  needed: number;
  /** The account is not opened yet, which is what the SOL is for. */
  opening: boolean;
  /** What carrying on does, as a button: "Open paper account". */
  continueLabel: string;
  onContinue: () => void;
  /** Asks the screen to read the wallet's balance again. */
  onGot: () => void;
}) {
  const wallet = signer.address;
  const [read, setRead] = useState<{ wallet: string; state: State; sol: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [faucet, setFaucet] = useState(false);
  const enough = balance !== null && balance >= needed;

  /** Asks again what a claim can do for this wallet, after something went wrong (it is not run from an effect). */
  const check = useCallback(async () => {
    try {
      const j = await json<{ state: State; sol: number }>(await fetch(`/api/paper/claim?wallet=${wallet}`, { cache: "no-store" }), "");
      setRead({ wallet, state: j.state, sol: j.sol });
    } catch {
      setRead({ wallet, state: "off", sol: 0.05 });
    }
  }, [wallet]);

  useEffect(() => {
    if (!open) return;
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
  }, [open, wallet]);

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
      // Whatever went wrong, things may have changed (the wallet claimed, or the vault ran out): look again.
      void check();
    } finally {
      setBusy(false);
    }
  }, [signer, wallet, needed, onGot, check]);

  /** Puts the wallet's address on the clipboard. Returns whether it worked: the address is in the box either way, to select and copy by hand. */
  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(wallet);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      return true;
    } catch {
      return false;
    }
  }, [wallet]);

  /** The public faucet signs people in and checks them, so it cannot be asked from here: this copies the address and opens it. */
  const openFaucet = useCallback(async () => {
    await copy();
    window.open(FAUCET, "_blank", "noopener,noreferrer");
    setFaucet(true);
  }, [copy]);

  const why =
    state === "claimed" ? `This wallet already had its ${sol} test SOL.`
    : state === "empty" ? "The test SOL Stryke gives out is all taken for now."
    : state === "limit" ? "Today's test SOL is all given out. Try again tomorrow."
    : state === "other" ? "Stryke gives test SOL to the wallet you signed in with, and this isn't it."
    : "";

  return (
    <Modal open={open} onClose={onClose} title={enough ? "You have test SOL" : "Get test SOL"} className="sm:max-w-md">
      {enough ? (
        <div className="flex flex-col gap-5">
          <p className="flex items-start gap-2 text-sm leading-relaxed"><Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> This wallet now has enough test SOL for network fees.</p>
          <div className="flex justify-end">
            <button type="button" onClick={onContinue} className={solid}>{continueLabel}</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <p className="text-sm leading-relaxed text-muted-foreground">
            {opening ? `Opening your paper account takes about ${needed} test SOL.` : "This wallet is nearly out of test SOL for network fees."}{" "}
            {canClaim
              ? `Stryke gives you ${sol} for free, once per wallet: you sign a message to ask for it.`
              : state === null
                ? ""
                : `${why || "Stryke can't give out test SOL right now."} The public faucet has some, but it asks you to sign in with GitHub.`}{" "}
            Test SOL only works on the test network.
          </p>
          {error && (
            <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">
              {/* Where the message points to the public faucet, those words open it (with the address copied), kept on one line. */}
              {(() => {
                const at = error.indexOf("public faucet");
                if (at < 0) return error;
                const before = error.slice(0, at).replace(/(\S+\s*)$/, "");
                const lastWord = error.slice(before.length, at);
                return (
                  <>
                    {before}
                    <span className="whitespace-nowrap">
                      {lastWord}
                      <button type="button" onClick={() => void openFaucet()} className="font-bold underline underline-offset-4 hover:text-primary">public faucet</button>
                      {error.slice(at + "public faucet".length)}
                    </span>
                  </>
                );
              })()}
            </p>
          )}

          {state === null ? (
            <div className="flex justify-end">
              <div className="h-11 w-44 animate-pulse bg-muted" role="status" aria-label="Checking" />
            </div>
          ) : canClaim ? (
            // The way for nearly everyone: one button. The public faucet is not offered while this works.
            <div className="flex justify-end">
              <button type="button" onClick={() => void claim()} disabled={busy} className={solid}>
                {busy && <MarkLoader className="size-4" />} {busy ? "Waiting for your wallet" : `Get ${sol} test SOL`}
              </button>
            </div>
          ) : (
            // Only when Replay cannot give it: the wallet's address to paste into the public faucet, and its limit.
            <>
              <div className="flex flex-col gap-2">
                <span id="test-sol-address-label" className="text-sm font-bold">Your wallet address</span>
                {/* The box and the button meet with no gap, as in Replay's forms: the box has its bottom-left corner cut, the button its top-right. */}
                <div className="flex">
                  <div className="cut-bl h-11 min-w-0 flex-1">
                    {/* One line that scrolls sideways (its scrollbar hidden): the line is as tall as the box so the address sits in the middle. The cut corner's element has no overflow of its own. */}
                    <p tabIndex={0} aria-labelledby="test-sol-address-label" className="h-full select-all overflow-x-auto whitespace-nowrap px-3 font-mono text-xs leading-[2.75rem] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{wallet}</p>
                  </div>
                  <Button type="button" onClick={() => void copy()} className="cut-tr cut-primary h-11 shrink-0 gap-2 rounded-none border-0 px-5 text-sm font-bold text-primary-foreground">
                    {copied ? <Check className="size-4" aria-hidden /> : null}
                    {copied ? "Copied" : "Copy"}
                  </Button>
                </div>
              </div>
              <div className="flex flex-col gap-1 text-xs text-muted-foreground">
                <p className="whitespace-nowrap">Public faucet: 2 requests every 8 hours.</p>
                {faucet && <p>Paste your address there and choose Devnet.</p>}
              </div>
              <div className="flex justify-end">
                <button type="button" onClick={() => void openFaucet()} className={solid}>Open the public faucet</button>
              </div>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
