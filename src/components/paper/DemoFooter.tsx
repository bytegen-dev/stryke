"use client";

import { Check, Copy, RotateCcw } from "lucide-react";
import { useState } from "react";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { shortMint } from "@/lib/format.ts";

/**
 * The foot of both Demo tabs, worded the same: the demo account's address (or that it opens with the first trade), the trade count and the wallet in use with its switch,
 * and Reset account once there is something to start over from.
 */
export function DemoFooter({ address, opened, tradeCount, onChooseWallet, onReset }: { address: string; opened: boolean; tradeCount: bigint; onChooseWallet: () => void; /** Absent until there is something to reset. */ onReset?: () => void }) {
  const { isReplayWallet, hasReplayWallet, disconnect } = useSigningWallet();
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
        {opened ? (
          <p className="flex items-center gap-1">
            <span>Demo account {shortMint(address)}</span>
            <button
              type="button"
              onClick={() => void navigator.clipboard?.writeText(address).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)))}
              aria-label={copied ? "Address copied" : "Copy the demo account address"}
              title={copied ? "Copied" : address}
              className="grid size-6 shrink-0 place-items-center transition-colors hover:text-foreground"
            >
              {copied ? <Check className="size-3.5 text-primary" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
            </button>
          </p>
        ) : (
          <p>Your demo account opens with your first trade.</p>
        )}
        <p>
          {opened && <>{tradeCount.toString()} {tradeCount === 1n ? "trade" : "trades"} · </>}
          {isReplayWallet ? "Your Stryke wallet" : "Your connected wallet"} ·{" "}
          <button type="button" onClick={onChooseWallet} className="underline underline-offset-4 hover:text-foreground">Use another wallet</button>
          {!isReplayWallet && hasReplayWallet && (
            <>
              {" "}·{" "}
              <button type="button" onClick={disconnect} className="underline underline-offset-4 hover:text-foreground">Use your Stryke wallet</button>
            </>
          )}
        </p>
      </div>
      {onReset && (
        <button type="button" onClick={onReset} className="inline-flex h-9 shrink-0 items-center gap-2 border border-destructive/50 px-4 text-sm font-bold text-destructive transition-colors hover:border-destructive hover:bg-destructive hover:text-white">
          <RotateCcw className="size-4" aria-hidden /> Reset account
        </button>
      )}
    </div>
  );
}
