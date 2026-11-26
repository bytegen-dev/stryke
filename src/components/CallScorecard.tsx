"use client";

import { BookOpen, ExternalLink, EyeOff, Eye, Monitor, Send, ShieldCheck, Upload } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Hint } from "@/components/Hint";
import { MarkLoader } from "@/components/MarkLoader";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { CallPrice } from "@/lib/trade/price.ts";
import { callerStats, describeRule, ruleResults, type ScoredCall } from "@/lib/trade/score.ts";
import { parseTelegramExport, type ParsedChat } from "@/lib/trade/telegram.ts";
import { shortMint } from "@/lib/format.ts";
import { DOC_PAGES } from "@/lib/links.ts";
import { cn } from "@/lib/utils";

/** The most recent calls scored: each coin is a price lookup on the free sources, so a very long chat is scored by its latest calls. */
const MAX_SCORED = 150;
/** Coins asked for at a time (the server takes at most 12). */
const CHUNK = 10;
/** How many times a coin the server ran out of time for is asked for again before it is given up on. */
const MAX_ROUNDS = 4;

const times = (n: number) => `${n >= 10 ? n.toFixed(0) : n.toFixed(1)}x`;
const percent = (multiple: number) => `${multiple >= 1 ? "+" : "-"}${Math.abs((multiple - 1) * 100).toFixed(0)}%`;
function hours(h: number): string {
  if (h < 1) return `${Math.max(1, Math.round(h * 60))}m`;
  return h < 48 ? `${h.toFixed(0)}h` : `${(h / 24).toFixed(0)}d`;
}

/**
 * The call scorecard: pick a Telegram chat export, and it finds the coins called in it, prices them from the moment of each call, and shows each caller's record
 * and which exit rule would have worked best. The chat is read here in the browser; only coin addresses, times and caller names are sent to be priced, a few
 * coins at a time, so a long chat shows progress and never waits on one slow request.
 */
export function CallScorecard() {
  const [parsed, setParsed] = useState<ParsedChat | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, CallPrice>>({});
  const [scoring, setScoring] = useState(false);
  const [finished, setFinished] = useState(false);
  const [mask, setMask] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => () => abort.current?.abort(), []);

  // The calls that will be scored: the most recent ones, newest first so the first answers are the freshest.
  const selected = useMemo(() => (parsed ? [...parsed.calls].sort((a, b) => b.time - a.time).slice(0, MAX_SCORED) : []), [parsed]);

  async function pick(file: File | undefined) {
    if (!file) return;
    abort.current?.abort();
    setError(null);
    setResults({});
    setFinished(false);
    setScoring(false);
    try {
      const json = JSON.parse(await file.text());
      const chat = parseTelegramExport(json);
      if (chat.calls.length === 0) {
        setParsed(null);
        setError("No token addresses were found in that chat. Calls are found by the token's address, so a chat that only names tickers will not show up.");
        return;
      }
      setParsed(chat);
    } catch (e) {
      setParsed(null);
      setError(e instanceof SyntaxError ? "That file isn't JSON. Export the chat from Telegram Desktop in the JSON format and upload result.json." : e instanceof Error ? e.message : "Couldn't read that file.");
    }
  }

  async function score() {
    if (scoring || selected.length === 0) return;
    const ctl = new AbortController();
    abort.current = ctl;
    setScoring(true);
    setFinished(false);
    setError(null);
    setResults({});
    const got: Record<string, CallPrice> = {};
    let queue = selected.map((c) => ({ mint: c.mint, time: c.time }));
    try {
      for (let round = 0; round < MAX_ROUNDS && queue.length > 0; round++) {
        const again: typeof queue = [];
        for (let i = 0; i < queue.length; i += CHUNK) {
          const res = await fetch("/api/calls/price", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ calls: queue.slice(i, i + CHUNK) }), signal: ctl.signal });
          if (!res.ok) {
            const j = (await res.json().catch(() => null)) as { error?: unknown } | null;
            throw new Error(typeof j?.error === "string" ? j.error : "Couldn't price these calls. Try again shortly.");
          }
          const { results: r } = (await res.json()) as { results: Record<string, CallPrice> };
          for (const c of queue.slice(i, i + CHUNK)) {
            const one = r[c.mint];
            if (!one || one.status === "later") again.push(c);
            else got[c.mint] = one;
          }
          setResults({ ...got });
        }
        queue = again;
      }
      // Whatever the server never had time for counts as not priced, so the page can finish.
      for (const c of queue) got[c.mint] = { status: "unpriced" };
      setResults({ ...got });
      setFinished(true);
    } catch (e) {
      if (!ctl.signal.aborted) {
        setError(e instanceof Error ? e.message : "Couldn't price these calls. Try again shortly.");
        // What was priced before it stopped is still shown.
        setFinished(Object.keys(got).length > 0);
      }
    } finally {
      if (!ctl.signal.aborted) setScoring(false);
    }
  }

  const answered = useMemo(() => selected.filter((c) => results[c.mint]), [selected, results]);
  const scored: ScoredCall[] = useMemo(() => answered.map((c) => ({ ...c, outcome: results[c.mint].status === "ok" ? (results[c.mint] as { status: "ok"; outcome: NonNullable<ScoredCall["outcome"]> }).outcome : null })), [answered, results]);
  const stats = useMemo(() => callerStats(scored), [scored]);
  const rules = useMemo(() => ruleResults(scored), [scored]);
  const pricedCount = scored.filter((c) => c.outcome).length;
  const order = useMemo(() => new Map((parsed ? [...new Set(parsed.calls.map((c) => c.caller))] : []).map((n, i) => [n, i + 1])), [parsed]);
  const name = (caller: string) => (mask ? `Caller ${order.get(caller) ?? "?"}` : caller);
  const hits = useMemo(() => scored.filter((c) => c.outcome).sort((a, b) => b.outcome!.peak - a.outcome!.peak).slice(0, 5), [scored]);
  const misses = useMemo(() => scored.filter((c) => c.outcome).sort((a, b) => a.outcome!.now - b.outcome!.now).slice(0, 5), [scored]);
  const best = rules.rules[0];
  const showResults = answered.length > 0;

  return (
    <div className="flex flex-col gap-8">
      {/* Choosing the chat. */}
      <section className="grid gap-6 border border-border bg-secondary p-5 sm:p-6 lg:grid-cols-[1.15fr_1fr]" aria-label="Your chat">
        <div className="flex min-w-0 flex-col gap-5">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <input ref={input} type="file" accept=".json,application/json" className="sr-only" aria-label="Telegram chat export" onChange={(e) => void pick(e.target.files?.[0]).then(() => { if (input.current) input.current.value = ""; })} />
          <button type="button" onClick={() => input.current?.click()} disabled={scoring} className="cut-btn inline-flex h-11 items-center gap-2 px-5 text-sm font-bold disabled:opacity-60">
            <Upload className="size-4" aria-hidden /> {parsed ? "Choose another chat" : "Choose your chat export"}
          </button>
          {parsed && !scoring && !finished && (
            <button type="button" onClick={() => void score()} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold">
              Score {selected.length} {selected.length === 1 ? "call" : "calls"}
            </button>
          )}
        </div>
        {!parsed && (
          <ol className="flex flex-col gap-2 text-sm leading-relaxed text-muted-foreground">
            <li>1. In Telegram Desktop, open the chat.</li>
            <li>
              2. Choose <strong className="font-bold text-foreground">Export chat history</strong>.
            </li>
            <li>
              3. Pick the <strong className="font-bold text-foreground">JSON</strong> format.
            </li>
            <li>
              4. Upload the <code className="text-foreground">result.json</code> it makes.
            </li>
          </ol>
        )}
        {parsed && (
          <p className="text-sm">
            <span className="font-bold">{parsed.name}</span>: {parsed.messages.toLocaleString("en-US")} messages, <span className="font-bold">{parsed.calls.length.toLocaleString("en-US")}</span> tokens called by <span className="font-bold">{parsed.callers}</span> {parsed.callers === 1 ? "person" : "people"}.
            {parsed.calls.length > MAX_SCORED && <span className="text-muted-foreground"> The most recent {MAX_SCORED} are scored.</span>}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm font-bold">
            {error}
          </p>
        )}
        {scoring && (
          <div className="flex flex-col gap-2" role="status">
            <div className="h-1.5 w-full bg-border" aria-hidden>
              <div className="h-full bg-primary transition-[width] duration-300" style={{ width: `${Math.round((answered.length / Math.max(1, selected.length)) * 100)}%` }} />
            </div>
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <MarkLoader className="size-4" /> Pricing tokens, {answered.length} of {selected.length}. This takes a minute or two.
            </p>
          </div>
        )}
        </div>

        <aside aria-label="What happens to your chat" className="flex flex-col gap-4 border-t border-border pt-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
          <h2 className="flex items-center gap-2 text-sm font-bold">
            <ShieldCheck className="size-4 text-primary" aria-hidden /> What happens to your chat
          </h2>
          <ul className="flex flex-col gap-3 text-sm leading-relaxed text-muted-foreground">
            <li className="flex gap-3">
              <Monitor className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              <span>It is read in this browser. The file itself is never uploaded.</span>
            </li>
            <li className="flex gap-3">
              <Send className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              <span>Only each token&rsquo;s address and the time it was called are sent, to look up prices. Who said what stays in your browser.</span>
            </li>
          </ul>
          <div className="mt-auto flex flex-wrap gap-x-5 gap-y-2 pt-1 text-sm">
            <a href={DOC_PAGES.scorecard} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-bold underline underline-offset-4 hover:text-primary">
              <BookOpen className="size-4" aria-hidden /> Read how it works <ExternalLink className="size-3.5 opacity-60" aria-hidden />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
            <a href={DOC_PAGES.safety} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-muted-foreground underline underline-offset-4 hover:text-foreground">
              Is this safe? <ExternalLink className="size-3.5 opacity-60" aria-hidden />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </div>
        </aside>
      </section>

      {showResults && (
        <>
          <section className="flex flex-col gap-2" aria-label="Summary">
            <p className="text-sm leading-relaxed">
              <span className="font-bold">{pricedCount}</span> of {answered.length} calls could be priced. The rest had no price history, usually tokens that no longer trade, so these results lean optimistic.
              Everything is with hindsight, from candles that are coarse for old calls: it shows how the calls did, not how the next one will.
            </p>
            <button type="button" onClick={() => setMask((m) => !m)} className="inline-flex w-fit items-center gap-1.5 text-sm font-bold text-foreground underline underline-offset-4 hover:text-primary">
              {mask ? <Eye className="size-4" aria-hidden /> : <EyeOff className="size-4" aria-hidden />} {mask ? "Show names" : "Mask names"}
            </button>
          </section>

          {/* The rule that worked best over these calls. */}
          {best && rules.hold && (
            <section aria-label="A rule from these calls" className="flex flex-col gap-3 border border-primary/40 bg-card/60 p-5 sm:p-6">
              <h2 className="text-lg font-bold">What worked best on these calls</h2>
              <p className="font-heading text-2xl font-medium sm:text-3xl">{describeRule(best.tp, best.sl)}</p>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Averaged <span className="font-bold text-foreground">{percent(best.average)}</span> per call over {best.calls} priced calls (the middle call {percent(best.median)}, {Math.round(best.winRate * 100)}% ended up).
                Holding every call to the end averaged <span className="font-bold text-foreground">{percent(rules.hold.average)}</span>.
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                A rule picked after the fact will always look good on the calls it was picked from. It assumes you could sell at the target price, and real exits slip, most of all in thin tokens. Treat it as a hint about when to take profit, not a promise.
              </p>
            </section>
          )}

          {/* Each caller's record. */}
          <section aria-label="Callers" className="overflow-x-auto border border-border bg-background/80 backdrop-blur-xl">
            <Table className="min-w-[720px]">
              <TableHeader className="bg-card">
                <TableRow className="hover:bg-transparent">
                  {["Caller", "Calls", "Doubled", "Median best", "Median now", "Rugged", "Median time to best"].map((h, i) => (
                    <TableHead key={h} className={cn("sticky top-0 bg-card text-sm text-muted-foreground", i > 0 && "text-right")}>
                      {h}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {stats.map((s) => (
                  <TableRow key={s.caller} className="odd:bg-muted/40 hover:bg-muted/60">
                    <TableCell className="max-w-[14rem] truncate font-bold">{name(s.caller)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {s.priced === s.calls ? s.calls : <Hint text={`${s.calls} calls, ${s.priced} could be priced. The figures are over those.`}>{s.priced} of {s.calls}</Hint>}
                    </TableCell>
                    {s.priced === 0 ? (
                      <TableCell colSpan={5} className="text-right text-muted-foreground">
                        Not priced
                      </TableCell>
                    ) : (
                      <>
                        <TableCell className="text-right tabular-nums">
                          {s.doubled} <span className="text-xs text-muted-foreground">({Math.round((s.doubled / s.priced) * 100)}%)</span>
                        </TableCell>
                        <TableCell className={cn("text-right font-bold tabular-nums", s.medianPeak >= 2 ? "text-primary" : "")}>{times(s.medianPeak)}</TableCell>
                        <TableCell className={cn("text-right font-bold tabular-nums", s.medianNow < 1 ? "text-destructive" : "text-primary")}>{times(s.medianNow)}</TableCell>
                        <TableCell className="text-right tabular-nums">{s.rugged}</TableCell>
                        <TableCell className="text-right tabular-nums">{hours(s.medianHoursToPeak)}</TableCell>
                      </>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>

          {/* The best and the worst calls. */}
          <div className="grid gap-6 sm:grid-cols-2">
            <CallList title="Biggest hits" calls={hits} name={name} value={(c) => times(c.outcome!.peak)} caption="best price after the call" good />
            <CallList title="Worst calls" calls={misses} name={name} value={(c) => times(c.outcome!.now)} caption="where it ended" />
          </div>
        </>
      )}
    </div>
  );
}

function CallList({ title, calls, name, value, caption, good }: { title: string; calls: ScoredCall[]; name: (caller: string) => string; value: (c: ScoredCall) => string; caption: string; good?: boolean }) {
  if (calls.length === 0) return null;
  return (
    <section aria-label={title} className="flex flex-col border border-border bg-secondary">
      <h2 className="border-b border-border px-4 py-3 text-base font-bold">{title}</h2>
      <ul>
        {calls.map((c) => (
          <li key={c.mint} className="flex items-center justify-between gap-3 border-b border-border/60 px-4 py-2.5 text-sm last:border-b-0">
            <span className="flex min-w-0 flex-col">
              <a href={`https://solscan.io/token/${c.mint}`} target="_blank" rel="noreferrer" className="w-fit font-bold underline-offset-4 hover:text-primary hover:underline" title={c.mint}>
                {shortMint(c.mint)}
              </a>
              <span className="truncate text-xs text-muted-foreground">called by {name(c.caller)}</span>
            </span>
            <span className="flex flex-col items-end">
              <span className={cn("font-bold tabular-nums", good ? "text-primary" : "text-destructive")}>{value(c)}</span>
              <span className="text-xs text-muted-foreground">{caption}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
