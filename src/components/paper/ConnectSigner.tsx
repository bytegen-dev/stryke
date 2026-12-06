"use client";

import Image from "next/image";
import { Wallet } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { useWallets } from "@/components/useWallets";
import { WalletCancelled } from "@/lib/wallet/standard.ts";

/** The wallets in this browser, each one a button that connects it for signing. Nothing is sent by connecting. */
export function ConnectSigner({ onConnected, quietWhenEmpty = false }: { onConnected?: () => void; /** Says nothing when there is no wallet in the browser (another way in is shown). */ quietWhenEmpty?: boolean } = {}) {
  const t = useTranslations("demo");
  const { connect } = useSigningWallet();
  const { wallets } = useWallets();
  const [error, setError] = useState<string | null>(null);
  if (wallets.length === 0) return quietWhenEmpty ? null : <p className="text-sm text-muted-foreground">{t("noWallet")}</p>;
  return (
    <div className="flex w-full max-w-xs flex-col gap-2">
      {wallets.map((w) => (
        <button
          key={w.id}
          type="button"
          onClick={() => {
            setError(null);
            void connect(w).then(() => onConnected?.()).catch((e) => !(e instanceof WalletCancelled) && setError(e instanceof Error ? e.message : t("cantConnect")));
          }}
          className="flex h-11 items-center gap-2 border border-border px-3 text-left text-sm font-bold transition-colors hover:border-primary/50"
        >
          {w.icon ? <Image src={w.icon} alt="" width={20} height={20} unoptimized className="size-5" /> : <Wallet className="size-4" aria-hidden />}
          {w.label}
        </button>
      ))}
      {error && <p role="alert" className="text-xs font-bold text-destructive">{error}</p>}
    </div>
  );
}
