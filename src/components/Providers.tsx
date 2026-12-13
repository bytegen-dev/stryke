"use client";

import { PrivyProvider } from "@privy-io/react-auth";
import { defaultSolanaRpcsPlugin } from "@privy-io/react-auth/solana";
import type { ReactNode } from "react";
import { arbitrum, base, bsc, mainnet, robinhood } from "viem/chains";
import { PrivySigner } from "@/components/paper/PrivySigner";
import { PrivyFlow } from "@/components/PrivyFlow";
import { PRIVY_APP_ID, privyEnabled } from "@/lib/privy/client.ts";
import { elysium } from "@/lib/wallet/evm.ts";

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "";

/**
 * The one mount point for Privy. Without a valid app id nothing is mounted and the wallet sign-in works as before: a half-set environment must leave the app usable.
 *
 * The config uses Privy's current spelling: embedded wallets are nested per chain family (the older flat `embeddedWallets.createOnLogin` is silently ignored, giving
 * no wallet and no error). Creation on login is "off" on purpose: Privy's own "creating your wallet" screen crashed when a login came back from Google ("Cannot
 * destructure property 'onSuccess' of 'f.createWallet'"), and PrivyFlow already makes the wallet itself when a login has none. The login methods only FILTER what the Privy dashboard already
 * enables: they cannot switch a method on there. Privy's own default Solana RPCs are added so its signing screen can open (it throws "No RPC configuration found"
 * otherwise); they are keyed by the public app id only, so no private RPC key reaches the browser.
 */
export function Providers({ children }: { children: ReactNode }) {
  if (!privyEnabled()) return <>{children}</>;
  return (
    <PrivyProvider
      appId={PRIVY_APP_ID}
      config={{
        loginMethods: ["email", "google", "passkey"],
        embeddedWallets: { solana: { createOnLogin: "off" } },
        // The EVM chains Privy's wallets may send on: the ones trades and transfers are offered on.
        supportedChains: [mainnet, base, bsc, arbitrum, robinhood, elysium],
        defaultChain: mainnet,
        appearance: {
          theme: "dark",
          accentColor: "#3dffbd",
          walletChainType: "solana-only",
          // Privy draws its modal on its own domain, so the logo must be an absolute https address; without one it is left out rather than shown broken.
          ...(SITE.startsWith("https://") ? { logo: `${SITE.replace(/\/$/, "")}/icons/icon-192.png` } : {}),
        },
        plugins: [defaultSolanaRpcsPlugin()],
      }}
    >
      <PrivyFlow />
      <PrivySigner />
      {children}
    </PrivyProvider>
  );
}
