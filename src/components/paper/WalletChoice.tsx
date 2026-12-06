"use client";

import { useTranslations } from "next-intl";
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
  const t = useTranslations("demo");
  const pp = useTranslations("perps");
  const { isReplayWallet } = useSigningWallet();
  const me = useMe();
  // Signed in with email or Google, so there should be a Stryke wallet; when there is none, the person is offered the sign-in that brings it back.
  const viaPrivy = privyEnabled() && Boolean(me?.account.login);
  return (
    <Section title={t("account")} icon={FlaskConical}>
      <EmptyState
        icon={Wallet}
        title={hasSigner ? t("chooseWallet") : viaPrivy ? t("useStrykeToPractice") : pp("connectToPractice")}
        action={
          <div className="flex w-full flex-col items-center gap-3">
            {!hasSigner && viaPrivy && <ReplayWalletPrompt />}
            <ConnectSigner onConnected={onDone} quietWhenEmpty={!hasSigner && viaPrivy} />
            {hasSigner && <button type="button" onClick={onDone} className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">{isReplayWallet ? t("keepStryke") : t("keepThis")}</button>}
          </div>
        }
      >
        {!hasSigner && viaPrivy ? t("lostLogin", { start: START }) : t("belongs", { start: START })}
      </EmptyState>
    </Section>
  );
}
