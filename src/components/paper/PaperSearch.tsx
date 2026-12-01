"use client";

import { Flame, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Modal } from "@/components/kit/Modal";
import { TokenLogo } from "@/components/TokenLogo";
import { Skeleton } from "@/components/ui/skeleton";
import { useTokenBriefs } from "@/components/useTokenBriefs";
import { shortMint } from "@/lib/format.ts";
import { paperTokenHref } from "@/lib/paper/link.ts";
import { fmtChange } from "@/lib/tokens/format.ts";
import { isMint, type TokenHit } from "@/lib/tokens/search.ts";
import type { TrendingToken } from "@/lib/tokens/trending.ts";
import { cn } from "@/lib/utils";

/** A window to search for a token to practice on: a name, a ticker or a pasted address. Choosing one opens its paper trading page. */
export function PaperSearchDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Search for a token" className="sm:max-w-lg">
      <SearchBody onPick={onClose} />
    </Modal>
  );
}

function SearchBody({ onPick }: { onPick: () => void }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [hits, setHits] = useState<{ q: string; list: TokenHit[] } | null>(null);
  const q = text.trim();
  const pasted = isMint(q);
  // The hot tokens, shown until the person starts searching.
  const [hot, setHot] = useState<TrendingToken[] | null>(null);
  const briefs = useTokenBriefs(useMemo(() => (hot ?? []).map((t) => t.mint), [hot]));
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await fetch("/api/tokens/trending", { cache: "no-store" });
        const j = (await res.json().catch(() => null)) as { tokens?: TrendingToken[] } | null;
        if (alive) setHot(res.ok ? (j?.tokens ?? []).slice(0, 6) : []);
      } catch {
        if (alive) setHot([]);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (q.length < 2 || pasted) return;
    let alive = true;
    const id = setTimeout(async () => {
      try {
        const res = await fetch(`/api/tokens/search?q=${encodeURIComponent(q)}`);
        const j = (await res.json().catch(() => null)) as { hits?: TokenHit[] } | null;
        if (alive) setHits({ q, list: res.ok ? (j?.hits ?? []).slice(0, 8) : [] });
      } catch {
        if (alive) setHits({ q, list: [] });
      }
    }, 280);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [q, pasted]);

  const go = (mint: string) => {
    onPick();
    router.push(paperTokenHref(mint));
  };
  const list = hits && hits.q === q ? hits.list : null;
  const row = "flex h-12 items-center gap-3 border border-border px-3 text-left text-sm font-bold transition-colors hover:border-primary/50";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex h-11 items-center gap-3 border border-input px-3 transition-colors focus-within:border-primary/50">
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <input
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            if (pasted) go(q);
            else if (list && list.length > 0) go(list[0].mint);
          }}
          placeholder="Name, ticker or address"
          aria-label="Search for a token"
          autoComplete="off"
          spellCheck={false}
          className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>
      <div className="flex min-h-40 flex-col gap-2">
        {q.length < 2 ? (
          hot === null ? (
            <div className="flex flex-col gap-2" role="status" aria-label="Reading hot tokens">
              <Skeleton className="h-4 w-12" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : hot.length > 0 ? (
            <>
              <h3 className="flex items-center gap-2 text-xs text-muted-foreground"><Flame className="size-4 text-primary" strokeWidth={1.75} aria-hidden /> Hot</h3>
              {hot.map((t) => (
                <button key={t.mint} type="button" onClick={() => go(t.mint)} className={row}>
                  <TokenLogo logo={briefs[t.mint]?.logo ?? null} alt={briefs[t.mint]?.altLogos} mint={t.mint} size={28} /> {t.symbol} <span className="min-w-0 flex-1 truncate text-xs font-normal text-muted-foreground">{briefs[t.mint]?.name}</span>
                  {t.change24h !== null && <span className={cn("shrink-0 text-xs tabular-nums", t.change24h >= 0 ? "text-primary" : "text-destructive")}>{fmtChange(t.change24h)}</span>}
                </button>
              ))}
            </>
          ) : null
        ) : pasted ? (
          <button type="button" onClick={() => go(q)} className={row}>
            <TokenLogo logo={null} mint={q} size={28} /> Open {shortMint(q)}
          </button>
        ) : list === null ? (
          <div className="flex flex-col gap-2" role="status" aria-label="Searching">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : list.length > 0 ? (
          list.map((h) => (
            <button key={h.mint} type="button" onClick={() => go(h.mint)} className={row}>
              <TokenLogo logo={h.logo} mint={h.mint} size={28} /> {h.symbol} <span className="truncate text-xs font-normal text-muted-foreground">{h.name} · {shortMint(h.mint)}</span>
            </button>
          ))
        ) : (
          <p className="text-sm text-muted-foreground">No token found. Check the name, or paste its address.</p>
        )}
      </div>
    </div>
  );
}
