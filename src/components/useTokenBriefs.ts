"use client";

import { useEffect, useRef, useState } from "react";
import { BATCH_MAX, type TokenBrief } from "@/lib/tokens/batch.ts";

/** Names, tickers, pictures, prices and market caps for the tokens in a table. Asks only for the ones it does not know yet, 30 at a time; a token with no pool stays without. */
export function useTokenBriefs(mints: string[]): Record<string, TokenBrief> {
  const [briefs, setBriefs] = useState<Record<string, TokenBrief>>({});
  const asked = useRef(new Set<string>());
  const key = mints.join(",");

  useEffect(() => {
    const todo = key.split(",").filter((m) => m && !asked.current.has(m));
    if (todo.length === 0) return;
    todo.forEach((m) => asked.current.add(m));
    let alive = true;
    void (async () => {
      for (let i = 0; i < todo.length; i += BATCH_MAX) {
        const chunk = todo.slice(i, i + BATCH_MAX);
        try {
          const res = await fetch(`/api/tokens/batch?mints=${chunk.join(",")}`);
          if (!res.ok) {
            chunk.forEach((m) => asked.current.delete(m)); // try these again next time
            continue;
          }
          const j = (await res.json()) as { tokens: Record<string, TokenBrief> };
          if (alive) setBriefs((prev) => ({ ...prev, ...j.tokens }));
        } catch {
          chunk.forEach((m) => asked.current.delete(m));
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [key]);

  return briefs;
}
