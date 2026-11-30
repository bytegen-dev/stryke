"use client";

import { useState } from "react";
import { WalletAvatar } from "@/components/kit/WalletAvatar";

/**
 * The picture of a token: its logo, or the next place it can be loaded from (`alt`) when one does not load, or a blocky picture made from its address when it has none or none
 * of them load.
 */
export function TokenLogo({ logo, alt = [], mint, size }: { logo: string | null; alt?: string[]; mint: string; size: number }) {
  const [failed, setFailed] = useState(0);
  const sources = [logo, ...alt].filter((s): s is string => !!s);
  const src = sources[failed];
  if (!src) return <WalletAvatar address={mint} size={size} />;
  // eslint-disable-next-line @next/next/no-img-element -- a token's own logo from its data source, any address, nothing for the image optimiser to do
  return <img key={src} src={src} alt="" width={size} height={size} referrerPolicy="no-referrer" onError={() => setFailed((n) => n + 1)} className="shrink-0 border border-border bg-white object-contain" style={{ width: size, height: size }} />;
}
