"use client";

import { Check, ShieldAlert, ShieldCheck, ShieldQuestion, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Hint } from "@/components/Hint";
import { useJson } from "@/components/research/useJson";
import { checklist, UNKNOWN, type Reason, type Safety } from "@/lib/safety/safety.ts";
import { cn } from "@/lib/utils";

type Found = { tokens: Record<string, Safety> };

function useSay() {
  const t = useTranslations("safety");
  return (r: Reason) => t(`reason_${r.code}`, { percent: r.percent ?? 0 });
}

/** The safety of the tokens in a list, by `chain:mint`, asked once per chain. */
export function useSafetyMap(tokens: { mint: string; chain: string }[]): Record<string, Safety> {
  const wanted = [...new Set(tokens.map((x) => `${x.chain}:${x.mint}`))].sort().join(",");
  const [found, setFound] = useState<Record<string, Safety>>({});
  useEffect(() => {
    if (!wanted) return;
    let alive = true;
    const byChain = new Map<string, string[]>();
    for (const [chain, mint] of wanted.split(",").map((k) => k.split(":"))) byChain.set(chain, [...(byChain.get(chain) ?? []), mint]);
    for (const [chain, mints] of byChain)
      fetch(`/api/tokens/safety?chain=${chain}&mints=${mints.join(",")}`, { cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<Found>) : null))
        .then((j) => alive && j && setFound((now) => ({ ...now, ...Object.fromEntries(Object.entries(j.tokens).map(([mint, s]) => [`${chain}:${mint}`, s])) })))
        .catch(() => {});
    return () => {
      alive = false;
    };
  }, [wanted]);
  return found;
}

/** A small shield beside a coin in a list, with what was found. Nothing for a coin with no red flags or one not checked. */
export function SafetyBadge({ safety }: { safety?: Safety }) {
  const t = useTranslations("safety");
  const say = useSay();
  if (!safety || (safety.level !== "danger" && safety.level !== "caution")) return null;
  const text = safety.reasons.map(say).join(" ");
  return (
    <Hint text={text} className={cn("inline-flex shrink-0 no-underline", safety.level === "danger" ? "text-destructive" : "text-amber-400")}>
      <ShieldAlert className="size-3.5" aria-label={`${t(safety.level === "danger" ? "danger" : "caution")}: ${text}`} />
    </Hint>
  );
}

/**
 * The shield beside a coin's name on its own page: its colour says what the check found, and its tooltip lists each check with a tick or a cross, and that the price can
 * still crash. Nothing while the check runs.
 */
export function SafetyShield({ mint, chain }: { mint: string; chain: string }) {
  const t = useTranslations("safety");
  const say = useSay();
  const [load] = useJson<Found>(`/api/tokens/safety?chain=${chain}&mints=${mint}`);
  if (load.state === "loading") return null;
  const found = (load.state === "ready" ? load.data.tokens[mint] : undefined) ?? UNKNOWN;
  const { level } = found;
  const flagged = level === "danger" || level === "caution";
  const Icon = flagged ? ShieldAlert : level === "none" ? ShieldCheck : ShieldQuestion;
  const rows = checklist(found, chain).map(({ check, found: reasons }) => ({ check, passed: reasons.length === 0, text: reasons.length ? reasons.map(say).join(" ") : t(`check_${check}`) }));
  const title = flagged ? t(level === "danger" ? "dangerTitle" : "cautionTitle") : null;
  const after = level === "unknown" ? t("unchecked") : t("crash");
  return (
    <Hint
      text={[title, ...rows.map((r) => r.text), after].filter(Boolean).join(" ")}
      content={
        <span className="flex flex-col gap-1.5">
          {title && <span className="font-bold">{title}</span>}
          {rows.map((r) => (
            <span key={r.check} className="flex items-start gap-2">
              {r.passed ? <Check className="mt-0.5 size-3.5 shrink-0 text-primary" strokeWidth={2.5} aria-hidden /> : <X className="mt-0.5 size-3.5 shrink-0 text-destructive" strokeWidth={2.5} aria-hidden />}
              <span>{r.text}</span>
            </span>
          ))}
          <span className={cn(rows.length > 0 && "border-t border-border pt-1.5 text-muted-foreground")}>{after}</span>
        </span>
      }
      className={cn("inline-flex shrink-0 no-underline", level === "danger" ? "text-destructive" : level === "caution" ? "text-amber-400" : level === "none" ? "text-primary" : "text-muted-foreground")}
    >
      <Icon className="size-5" strokeWidth={1.75} aria-label={title ?? t(level === "unknown" ? "unchecked" : "clear")} />
    </Hint>
  );
}

/** The same for a row that is itself a button: one word, with no tooltip to focus. */
export function SafetyWord({ safety }: { safety?: Safety }) {
  const t = useTranslations("safety");
  if (!safety || (safety.level !== "danger" && safety.level !== "caution")) return null;
  return <span className={cn("shrink-0 font-bold", safety.level === "danger" ? "text-destructive" : "text-amber-400")}>{t(safety.level === "danger" ? "danger" : "caution")}</span>;
}

/**
 * What the safety check found about one coin, in a buy window. With `onBlocked` a dangerous coin has to be accepted first, and buying waits while the check runs. When
 * nothing was found it says nothing.
 */
export function SafetyNotice({ mint, chain = "solana", onBlocked, className }: { mint: string; chain?: string; onBlocked?: (blocked: boolean) => void; className?: string }) {
  const t = useTranslations("safety");
  const say = useSay();
  const [load] = useJson<Found>(`/api/tokens/safety?chain=${chain}&mints=${mint}`);
  const [accepted, setAccepted] = useState<string | null>(null);
  const found = load.state === "ready" ? load.data.tokens[mint] : undefined;
  const level = found?.level ?? (load.state === "loading" ? null : "unknown");
  const blocked = level === null || (level === "danger" && accepted !== mint);
  useEffect(() => onBlocked?.(blocked), [blocked, onBlocked]);
  if (level === null) return onBlocked ? <p role="status" className={cn("text-xs text-muted-foreground", className)}>{t("checking")}</p> : null;
  if (level === "none") return null;
  if (level === "unknown")
    return (
      <p className={cn("flex items-start gap-2 text-xs leading-relaxed text-muted-foreground", className)}>
        <ShieldQuestion className="mt-0.5 size-3.5 shrink-0" aria-hidden /> <span>{t("unchecked")}</span>
      </p>
    );
  const bad = level === "danger";
  return (
    <div role="alert" className={cn("flex flex-col gap-2 border px-3 py-2.5 text-sm leading-relaxed", bad ? "border-destructive/50 bg-destructive/10" : "border-amber-400/40 bg-amber-400/10", className)}>
      <p className="flex items-center gap-2 font-bold">
        <ShieldAlert className={cn("size-4 shrink-0", bad ? "text-destructive" : "text-amber-400")} aria-hidden /> {t(bad ? "dangerTitle" : "cautionTitle")}
      </p>
      <ul className="list-disc pl-5 text-xs">
        {found?.reasons.map((r) => <li key={r.code}>{say(r)}</li>)}
      </ul>
      {bad && onBlocked && (
        <label className="flex items-start gap-2.5">
          <input type="checkbox" checked={accepted === mint} onChange={(e) => setAccepted(e.target.checked ? mint : null)} className="mt-0.5 size-4 shrink-0 accent-primary" />
          <span>{t("accept")}</span>
        </label>
      )}
    </div>
  );
}
