"use client";

import { useEffect, useRef, useState } from "react";
import { BATCH_MAX, type TokenBrief } from "@/lib/tokens/batch.ts";

/** Names, tickers, pictures, prices and market caps for the tokens in a table, on Solana unless `chain` names another. Asks only for the ones it does not know yet, 30 at a
 * time; a token with no pool stays without. An EVM address is only asked about with its chain. With `refreshMs`, every token is asked about again that often while the page is in view
 * (and when it comes back into view), so a price that decides a gain or loss does not stay as it was when the page opened. */
export function useTokenBriefs(mints: string[], chain = "solana", refreshMs = 0): Record<string, TokenBrief> {
  const [briefs, setBriefs] = useState<Record<string, TokenBrief>>({});
  const asked = useRef(new Set<string>());
  const key = mints.join(",");

  useEffect(() => {
    const todo = key.split(",").filter((m) => m && !asked.current.has(m) && (chain === "solana") !== m.startsWith("0x"));
    if (todo.length === 0) return;
    todo.forEach((m) => asked.current.add(m));
    void (async () => {
      for (let i = 0; i < todo.length; i += BATCH_MAX) {
        const chunk = todo.slice(i, i + BATCH_MAX);
        try {
          const res = await fetch(`/api/tokens/batch?mints=${chunk.join(",")}${chain === "solana" ? "" : `&chain=${chain}`}`);
          if (!res.ok) {
            chunk.forEach((m) => asked.current.delete(m)); // try these again next time
            continue;
          }
          const j = (await res.json()) as { tokens: Record<string, TokenBrief> };
          setBriefs((prev) => ({ ...prev, ...j.tokens })); // kept even if the effect has re-run since (strict mode runs it twice on mount)
        } catch {
          chunk.forEach((m) => asked.current.delete(m));
        }
      }
    })();
  }, [key, chain]);

  useEffect(() => {
    if (refreshMs <= 0) return;
    const all = key.split(",").filter((m) => m && (chain === "solana") !== m.startsWith("0x"));
    if (all.length === 0) return;
    let alive = true;
    const refresh = async () => {
      if (document.visibilityState !== "visible") return;
      for (let i = 0; i < all.length; i += BATCH_MAX) {
        const chunk = all.slice(i, i + BATCH_MAX);
        try {
          const res = await fetch(`/api/tokens/batch?mints=${chunk.join(",")}${chain === "solana" ? "" : `&chain=${chain}`}`);
          if (!res.ok || !alive) continue;
          const j = (await res.json()) as { tokens: Record<string, TokenBrief> };
          if (alive) setBriefs((prev) => ({ ...prev, ...j.tokens }));
        } catch {
          /* tried again at the next turn */
        }
      }
    };
    const id = setInterval(() => void refresh(), refreshMs);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      alive = false;
      clearInterval(id);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [key, chain, refreshMs]);

  return briefs;
}
