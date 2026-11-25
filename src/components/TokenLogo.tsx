"use client";

import { useState } from "react";
import { WalletAvatar } from "@/components/kit/WalletAvatar";

/** The picture of a token: its logo, or a blocky picture made from its address when it has none or it does not load. */
export function TokenLogo({ logo, mint, size }: { logo: string | null; mint: string; size: number }) {
  const [broken, setBroken] = useState(false);
  if (!logo || broken) return <WalletAvatar address={mint} size={size} />;
  // eslint-disable-next-line @next/next/no-img-element -- a token's own logo from its data source, any address, nothing for the image optimiser to do
  return <img src={logo} alt="" width={size} height={size} onError={() => setBroken(true)} className="shrink-0 border border-border bg-white object-contain" style={{ width: size, height: size }} />;
}
