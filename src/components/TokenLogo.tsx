"use client";

import { useState } from "react";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { logoSources, type LogoSource } from "@/lib/tokens/logo";

/**
 * The picture of a token, from everything the caller has for it (`from`, most specific first: see `logoSources`). Each place is tried in turn until one loads, and a blocky
 * picture made from the token's address stands in when there are none or none of them load. Every screen gives it the same things, so a token looks the same everywhere.
 */
export function TokenLogo({ from, mint, size }: { from: readonly LogoSource[]; mint: string; size: number }) {
  const sources = logoSources(from);
  // Which places have failed to load (by address), so a new list of places (a brief arriving) is tried from its start but a place that failed is not tried again.
  const [failed, setFailed] = useState<readonly string[]>([]);
  const src = sources.find((s) => !failed.includes(s));
  if (!src) return <WalletAvatar address={mint} size={size} />;
  // eslint-disable-next-line @next/next/no-img-element -- a token's own logo from its data source, any address, nothing for the image optimiser to do
  return <img key={src} src={src} alt="" width={size} height={size} referrerPolicy="no-referrer" onError={() => setFailed((f) => [...f, src])} className="shrink-0 border border-border bg-white object-contain" style={{ width: size, height: size }} />;
}
