"use client";

import { Check, ShieldAlert, ShieldCheck, ShieldQuestion, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Hint } from "@/components/Hint";
import { MarkLoader } from "@/components/MarkLoader";
import { useJson } from "@/components/research/useJson";
import { checklist, UNKNOWN, type Check as CheckId, type Reason, type Safety } from "@/lib/safety/safety.ts";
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

/** What each check's result reads as when it passes, and when it does not. */
const RESULT: Record<CheckId, [string, string]> = {
  sale: ["works", "failed"], rug: ["good", "risky"], freeze: ["off", "on"], move: ["off", "on"], fee: ["none", "yes"], transfer: ["none", "yes"],
  sell: ["no", "yes"], buy: ["works", "blocked"], tax: ["none", "yes"], owner: ["none", "yes"], pause: ["off", "on"], mint: ["off", "on"], code: ["public", "hidden"],
};

/**
 * The shield beside a coin's name on its own page: its colour says what the check found, and its tooltip is the list of checks, each with its result in a word and a
 * tick or a cross. Nothing while the check runs.
 */
export function SafetyShield({ mint, chain }: { mint: string; chain: string }) {
  const t = useTranslations("safety");
  const key = `${chain}:${mint}`;
  // A result this browser saw in the last half hour is shown at once, with nothing asked. (Drawn only after the page's own data, so never on the server.)
  const [saved] = useState(() => ({ key, safety: readShields()[key] }));
  const kept = saved.key === key ? saved.safety : undefined;
  const [load] = useJson<Found>(kept ? null : `/api/tokens/safety?chain=${chain}&mints=${mint}&sell=1`);
  const loading = !kept && load.state === "loading";
  const found = kept ?? (load.state === "ready" ? load.data.tokens[mint] : undefined) ?? UNKNOWN;
  useEffect(() => {
    if (!kept && load.state === "ready" && load.data.tokens[mint]) keepShield(key, load.data.tokens[mint]);
  }, [kept, load, mint, key]);
  const { level } = found;
  const flagged = level === "danger" || level === "caution";
  const Icon = flagged ? ShieldAlert : level === "none" ? ShieldCheck : ShieldQuestion;
  const rows = checklist(found, chain).map(({ check, found: reasons, percent: fairPercent }) => {
    const passed = reasons.length === 0;
    // A fee or a tax says how much.
    const percent = reasons.find((r) => r.percent)?.percent ?? fairPercent;
    return { check, passed, label: t(`check_${check}`), result: percent ? `${percent}%` : t(`result_${RESULT[check][passed ? 0 : 1]}`) };
  });
  const title = loading ? t("checking") : level === "unknown" ? t("unchecked") : t("checks");
  const score = rows.length ? `${rows.filter((r) => r.passed).length}/${rows.length}` : "";
  const spoken = [title, ...rows.map((r) => `${r.label}: ${r.result}`)].join(". ");
  return (
    <Hint
      text={spoken}
      content={
        !loading && rows.length ? (
          <span className="flex w-52 flex-col">
            <span className="flex items-center justify-between gap-4 border-b border-border pb-2 font-bold">
              {title} <span className="tabular-nums text-muted-foreground">{score}</span>
            </span>
            {rows.map((r) => (
              <span key={r.check} className="flex items-center gap-3 pt-2">
                <span className="flex-1 text-muted-foreground">{r.label}</span>
                <span className={cn("font-bold", !r.passed && "text-destructive")}>{r.result}</span>
                {r.passed ? <Check className="size-3.5 shrink-0 text-primary" strokeWidth={2.5} aria-hidden /> : <X className="size-3.5 shrink-0 text-destructive" strokeWidth={2.5} aria-hidden />}
              </span>
            ))}
          </span>
        ) : undefined
      }
      className={cn("inline-flex shrink-0 no-underline transition-colors duration-500", loading ? "text-primary" : level === "danger" ? "text-destructive" : level === "caution" ? "text-amber-400" : level === "none" ? "text-primary" : "text-muted-foreground")}
    >
      {/* The loading mark and the shield share one spot: when the check is done the mark turns away as the shield turns in. */}
      <span role="img" aria-label={spoken} className="relative grid size-5 place-items-center *:col-start-1 *:row-start-1">
        <span aria-hidden className={cn("transition-all duration-500 ease-out motion-reduce:transition-none", loading ? "scale-100 rotate-0 opacity-100" : "scale-50 rotate-90 opacity-0")}>
          <MarkLoader className="size-5" />
        </span>
        <Icon aria-hidden className={cn("size-5 transition-all duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] motion-reduce:transition-none", loading ? "scale-50 -rotate-90 opacity-0" : "scale-100 rotate-0 opacity-100")} strokeWidth={1.75} />
      </span>
    </Hint>
  );
}

/** The shields this browser has seen, each good until half an hour after its check was run. */
const SHIELDS = "stryke-safety";
const SHIELD_MS = 30 * 60_000;
function readShields(): Record<string, Safety> {
  try {
    const all = JSON.parse(localStorage.getItem(SHIELDS) ?? "{}") as Record<string, Safety>;
    return Object.fromEntries(Object.entries(all).filter(([, s]) => Date.now() - (s.checkedAt ?? 0) < SHIELD_MS));
  } catch {
    return {};
  }
}
/** Only an answer that says when it was checked is kept. */
function keepShield(key: string, safety: Safety): void {
  if (!safety.checkedAt) return;
  try {
    localStorage.setItem(SHIELDS, JSON.stringify({ ...readShields(), [key]: safety }));
  } catch {
    /* storage full or off: asked again next time */
  }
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
