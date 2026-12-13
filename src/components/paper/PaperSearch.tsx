"use client";

import { Flame, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChainFilter, type ChainChoice } from "@/components/kit/ChainFilter";
import { ChainIcon } from "@/components/kit/ChainIcon";
import { Modal } from "@/components/kit/Modal";
import { TokenLogo } from "@/components/TokenLogo";
import { Skeleton } from "@/components/ui/skeleton";
import { useTokenBriefs } from "@/components/useTokenBriefs";
import { useDemoBriefs } from "@/components/paper/useDemoBriefs";
import { CHAINS, type ChainId } from "@/lib/chain/chains.ts";
import { shortMint } from "@/lib/format.ts";
import { paperTokenHref } from "@/lib/paper/link.ts";
import { fmtChange, fmtCompactUsd, fmtPrice } from "@/lib/tokens/format.ts";
import { isEvm, isMint, type TokenHit } from "@/lib/tokens/search.ts";
import type { TrendingToken } from "@/lib/tokens/trending.ts";
import { cn } from "@/lib/utils";
import { useRemembered } from "@/components/useRemembered";

/** A window to search for a token: a name, a ticker or a pasted address. Choosing one opens its demo trading page, or with `live` its token page, where it is bought with a wallet. */
export function PaperSearchDialog({ open, onClose, live = false }: { open: boolean; onClose: () => void; live?: boolean }) {
  const t = useTranslations("demo");
  return (
    <Modal open={open} onClose={onClose} title={t("searchToken")} className="sm:max-w-lg">
      <SearchBody onPick={onClose} live={live} />
    </Modal>
  );
}

/** The strip's edges fade only where there is more to see. */
function fadeEdges(el: HTMLElement) {
  const left = el.scrollLeft > 2 ? 10 : 0;
  const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2 ? 22 : 0;
  const mask = `linear-gradient(to right, transparent, black ${left}px, black calc(100% - ${right}px), transparent)`;
  el.style.maskImage = mask;
  el.style.webkitMaskImage = mask;
}

/**
 * A token's price, market cap and the rest, tiny, in a strip that fades at its edges. While the pointer is on the row it belongs to, the strip slides to its end and back,
 * and it goes back to the start when the pointer leaves. It stays still for someone who asked for less motion.
 */
function Figures({ items }: { items: (string | null)[] }) {
  const t = useTranslations("demo");
  const box = useRef<HTMLDivElement>(null);
  const shown = items.filter((x): x is string => Boolean(x));
  const count = shown.length;
  useEffect(() => {
    const el = box.current;
    const row = el?.closest("button");
    if (!el || !row) return;
    fadeEdges(el);
    el.addEventListener("scroll", () => fadeEdges(el), { passive: true });
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let pos = 0;
    let dir = 1;
    let wait = 0;
    const tick = () => {
      const max = el.scrollWidth - el.clientWidth;
      if (max > 1) {
        if (wait > 0) wait--;
        else {
          pos = Math.min(max, Math.max(0, pos + dir * 0.7));
          el.scrollLeft = pos;
          if (pos >= max || pos <= 0) {
            dir = -dir;
            wait = 45;
          }
        }
      }
      raf = requestAnimationFrame(tick);
    };
    const enter = () => {
      cancelAnimationFrame(raf);
      pos = el.scrollLeft;
      dir = 1;
      wait = 15;
      raf = requestAnimationFrame(tick);
    };
    const leave = () => {
      cancelAnimationFrame(raf);
      pos = 0;
      el.scrollTo({ left: 0, behavior: "smooth" });
    };
    row.addEventListener("mouseenter", enter);
    row.addEventListener("mouseleave", leave);
    return () => {
      cancelAnimationFrame(raf);
      row.removeEventListener("mouseenter", enter);
      row.removeEventListener("mouseleave", leave);
    };
  }, [count]);
  if (count === 0) return null;
  return (
    <div ref={box} aria-label={t("priceAndCap")} className="flex w-28 shrink-0 items-center overflow-hidden whitespace-nowrap text-xs font-normal tabular-nums text-muted-foreground sm:w-36">
      {shown.map((x) => <span key={x} className="shrink-0 pr-3">{x}</span>)}
    </div>
  );
}

function SearchBody({ onPick, live }: { onPick: () => void; live: boolean }) {
  const t = useTranslations("demo");
  const router = useRouter();
  const [text, setText] = useState("");
  // Which chain to look on: every one the demo trades, or one.
  const [filter, setFilter] = useRemembered<ChainChoice>("search-chain", "all");
  const [hits, setHits] = useState<{ q: string; chain: string; list: TokenHit[] } | null>(null);
  const q = text.trim();
  // A pasted Solana address opens straight away; a pasted contract address is searched, since the same address can be on several chains.
  const pasted = isMint(q) && !isEvm(q) && (filter === "all" || filter === "solana");
  const hotChain: ChainId = filter === "all" ? "solana" : filter;
  // The hot tokens, shown until the person starts searching.
  const [hotRead, setHot] = useState<{ chain: ChainId; list: TrendingToken[] } | null>(null);
  // Null while the chain's list is being read (including just after the filter changed).
  const hot = hotRead && hotRead.chain === hotChain ? hotRead.list : null;
  const hotBriefs = useTokenBriefs(useMemo(() => (hot ?? []).map((t) => t.mint), [hot]), hotChain);
  // The found tokens' pictures too, each asked for on its own chain.
  const foundBriefs = useDemoBriefs(useMemo(() => (hits?.list ?? []).map((h) => ({ mint: h.mint, chain: h.chain })), [hits]));
  const briefs = useMemo(() => ({ ...hotBriefs, ...foundBriefs }), [hotBriefs, foundBriefs]);
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await fetch(`/api/tokens/trending?chain=${hotChain}`, { cache: "no-store" });
        const j = (await res.json().catch(() => null)) as { tokens?: TrendingToken[] } | null;
        if (alive) setHot({ chain: hotChain, list: res.ok ? (j?.tokens ?? []).slice(0, 6) : [] });
      } catch {
        if (alive) setHot({ chain: hotChain, list: [] });
      }
    })();
    return () => {
      alive = false;
    };
  }, [hotChain]);

  useEffect(() => {
    if (q.length < 2 || pasted) return;
    let alive = true;
    const id = setTimeout(async () => {
      try {
        const res = await fetch(`/api/tokens/search?q=${encodeURIComponent(q)}&chain=${filter}`);
        const j = (await res.json().catch(() => null)) as { hits?: TokenHit[] } | null;
        if (alive) setHits({ q, chain: filter, list: res.ok ? (j?.hits ?? []).slice(0, 8) : [] });
      } catch {
        if (alive) setHits({ q, chain: filter, list: [] });
      }
    }, 280);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [q, pasted, filter]);

  const go = (mint: string, chain: ChainId = "solana") => {
    onPick();
    router.push(live ? `/token/${mint}${chain !== "solana" ? `?chain=${chain}` : ""}` : paperTokenHref(mint, undefined, chain));
  };
  const list = hits && hits.q === q && hits.chain === filter ? hits.list : null;
  const row = "flex h-12 items-center gap-3 border border-border px-3 text-left text-sm font-bold transition-colors hover:border-primary/50";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2">
      <div className="flex h-11 min-w-0 flex-1 items-center gap-3 border border-input px-3 transition-colors focus-within:border-primary/50">
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <input
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            if (pasted) go(q);
            else if (list && list.length > 0) go(list[0].mint, list[0].chain);
          }}
          placeholder={t("searchTokenPh")}
          aria-label={t("searchToken")}
          autoComplete="off"
          spellCheck={false}
          className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>
      <ChainFilter value={filter} onChange={setFilter} />
      </div>
      <div className="flex min-h-40 flex-col gap-2">
        {q.length < 2 ? (
          hot === null ? (
            <div className="flex flex-col gap-2" role="status" aria-label={t("readingHot")}>
              <Skeleton className="h-4 w-12" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : hot.length > 0 ? (
            <>
              <h3 className="flex items-center gap-2 text-xs text-muted-foreground"><Flame className="size-4 text-primary" strokeWidth={1.75} aria-hidden /> {t("hot")}</h3>
              {hot.map((t) => (
                <button key={t.mint} type="button" onClick={() => go(t.mint, hotChain)} className={row}>
                  <TokenLogo from={[t.logo, briefs[t.mint]]} mint={t.mint} size={28} /> {t.symbol} <span className="min-w-0 flex-1 truncate text-xs font-normal text-muted-foreground">{briefs[t.mint]?.name}</span>
                  <Figures items={[fmtPrice(t.priceUsd), t.marketCap ? `MC ${fmtCompactUsd(t.marketCap)}` : null]} />
                  {t.change24h !== null && <span className={cn("shrink-0 text-xs tabular-nums", t.change24h >= 0 ? "text-primary" : "text-destructive")}>{fmtChange(t.change24h)}</span>}
                </button>
              ))}
            </>
          ) : null
        ) : pasted ? (
          <button type="button" onClick={() => go(q)} className={row}>
            <TokenLogo from={[]} mint={q} size={28} /> Open {shortMint(q)}
          </button>
        ) : list === null ? (
          <div className="flex flex-col gap-2" role="status" aria-label={t("searching")}>
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : list.length > 0 ? (
          list.map((h) => (
            <button key={`${h.chain}:${h.mint}`} type="button" onClick={() => go(h.mint, h.chain)} className={row}>
              <TokenLogo from={[h.logo, briefs[h.mint]]} mint={h.mint} size={28} /> {h.symbol} <ChainIcon chain={h.chain} className="size-3.5" /> <span className="min-w-0 flex-1 truncate text-xs font-normal text-muted-foreground">{h.name} · {shortMint(h.mint)}</span>
              <Figures items={[h.priceUsd ? fmtPrice(h.priceUsd) : null, h.marketCap ? t("mc", { value: fmtCompactUsd(h.marketCap) }) : null, t("liq", { value: fmtCompactUsd(h.liquidityUsd) }), t("vol", { value: fmtCompactUsd(h.volume24h) })]} />
            </button>
          ))
        ) : (
          <p className="text-sm text-muted-foreground">{filter === "all" ? t("noToken") : t("noTokenOn", { chain: CHAINS[filter].label })}</p>
        )}
      </div>
    </div>
  );
}
