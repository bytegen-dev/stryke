"use client";

import { FlaskConical, Wallet } from "lucide-react";
import { EmptyState, Section } from "@/components/kit/kit";
import { ConnectSigner } from "@/components/paper/ConnectSigner";
import { ReplayWalletPrompt } from "@/components/paper/ReplayWalletPrompt";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { useMe } from "@/components/useMe";
import { STARTING_USD } from "@/lib/paper/program.ts";
import { privyEnabled } from "@/lib/privy/client.ts";

const START = `$${STARTING_USD.toLocaleString("en-US")}`;

/**
 * Choosing the wallet that holds the demo account, the same on the Spot and Perps tabs: shown when there is no wallet to use yet, and when "Use another wallet" is pressed
 * (`hasSigner`, with a way to keep the one in use).
 */
export function WalletChoice({ hasSigner, onDone }: { hasSigner: boolean; onDone: () => void }) {
  const { isReplayWallet } = useSigningWallet();
  const me = useMe();
  // Signed in with email or Google, so there should be a Stryke wallet; when there is none, the person is offered the sign-in that brings it back.
  const viaPrivy = privyEnabled() && Boolean(me?.account.login);
  return (
    <Section title="Demo account" icon={FlaskConical}>
      <EmptyState
        icon={Wallet}
        title={hasSigner ? "Choose a wallet" : viaPrivy ? "Use your Stryke wallet to practice" : "Connect a wallet to practice"}
        action={
          <div className="flex w-full flex-col items-center gap-3">
            {!hasSigner && viaPrivy && <ReplayWalletPrompt />}
            <ConnectSigner onConnected={onDone} quietWhenEmpty={!hasSigner && viaPrivy} />
            {hasSigner && <button type="button" onClick={onDone} className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">Keep using {isReplayWallet ? "your Stryke wallet" : "this wallet"}</button>}
          </div>
        }
      >
        {!hasSigner && viaPrivy ? `You signed in with email or Google, but this browser has lost the login that unlocks your Stryke wallet. Sign in again to use it. Your demo account starts with ${START}, and every trade is approved in that wallet.` : `Your demo account belongs to the wallet you connect. It starts with ${START} for spot and perps, and every trade is approved in that wallet. The wallet needs a little test SOL, which you can get here.`}
      </EmptyState>
    </Section>
  );
}
