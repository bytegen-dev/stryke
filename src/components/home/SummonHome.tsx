"use client";

import { ArrowLeft, ArrowUpRight, BellRing, History, Plus, TrendingUp, Wallet } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { AGENT_PROFILE_EVENT, FastToggle, useFastMode, type AgentAsk, type Turn } from "@/components/AgentChat";
import { useRouter } from "next/navigation";
import { chatHandoff } from "@/lib/chatHandoff.ts";
import { AgentLogo } from "@/components/AgentLogo";
import { CadetBanner } from "@/components/CadetBanner";
import { Circle } from "@/components/home/Circle";
import { ScrollRow } from "@/components/kit/ScrollRow";
import { SpotlightText } from "@/components/SpotlightText";
import { MorphText } from "@/components/home/MorphText";
import { OMEN_DRAG, Omens, useOmens } from "@/components/home/Omens";
import { SignInGate } from "@/components/SignInGate";
import { HomeSkeleton } from "@/components/skeletons";
import { useMe } from "@/components/useMe";
import { Button } from "@/components/ui/button";
import type { Agent } from "@/lib/agent/profile.ts";
import { MarkLoader } from "@/components/MarkLoader";
import { motionReduced } from "@/lib/settings.ts";
import { cn } from "@/lib/utils";

/** A word in the intro that goes to its screen: underlined when hovered or focused. */
function IntroLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:underline">
      {children}
    </Link>
  );
}

/** How long the circle takes to answer before the chat takes its place. */
const SUMMON_MS = 850;

function useAgents(enabled: boolean) {
  const [read, setRead] = useState<{ agents: Agent[]; left: number | null } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const load = () =>
      void fetch("/api/agent", { cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<{ agents: Agent[]; left: number; provider: unknown }>) : null))
        .then((j) => alive && j && setRead({ agents: j.agents, left: j.provider ? null : j.left }))
        .catch(() => {});
    load();
    window.addEventListener(AGENT_PROFILE_EVENT, load);
    return () => {
      alive = false;
      window.removeEventListener(AGENT_PROFILE_EVENT, load);
    };
  }, [enabled]);
  return read;
}

/**
 * The first screen: a CoTrader waiting in its circle, a box to speak to it, and what is stirring in the wallets beside it. Saying something sets the circle off, and the
 * conversation opens where it stood.
 */
export function SummonHome() {
  const t = useTranslations("summon");
  const tc = useTranslations("chat");
  const router = useRouter();
  const me = useMe();
  const read = useAgents(Boolean(me));
  const { omens, wallets, status } = useOmens(Boolean(me));
  const locale = useLocale();
  const field = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<{ id: string; base?: string } | null>(null);
  const [phase, setPhase] = useState<"circle" | "summoning" | "go">("circle");
  const [draft, setDraft] = useState("");
  const asked = useRef<AgentAsk | null>(null);
  // Each CoTrader's conversation, absent until its saved one has been read.
  const [talk, setTalk] = useState<Record<string, Turn[]>>({});
  const [fast, toggleFast] = useFastMode();
  const [over, setOver] = useState(false); // an omen is being held over the circle
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const agents = read?.agents ?? [];
  // The default is who the person last made or chose, so a pick made before it changed (a new CoTrader was made) gives way to it.
  const defaultId = agents.find((a) => a.isDefault)?.id;
  const chosen = agents.find((a) => a.id === (picked && picked.base === defaultId ? picked.id : null)) ?? agents.find((a) => a.isDefault) ?? agents[0] ?? null;
  const id = chosen?.id;
  const turns = id ? talk[id] : undefined;
  const ready = Boolean(chosen && !chosen.asleep);
  const busy = phase !== "circle";

  // With a keyboard at hand the box is ready to type in; on a phone it is left alone, so the keyboard does not cover the page.
  useEffect(() => {
    if (ready && window.matchMedia("(pointer: fine)").matches) field.current?.focus();
  }, [ready, id]);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    const keep = (messages: Turn[]) => alive && setTalk((all) => (all[id] ? all : { ...all, [id]: messages }));
    fetch(`/api/agent/${id}/messages`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((m: { messages?: Turn[] } | null) => keep(m?.messages ?? []))
      .catch(() => keep([]));
    return () => {
      alive = false;
    };
  }, [id]);
  useEffect(() => () => clearTimeout(timer.current), []);
  // The conversation is the CoTrader's own chat screen: go there once the circle has done its work and what was said before is read.
  useEffect(() => {
    if (phase !== "go" || !id || !turns) return;
    chatHandoff.put({ agentId: id, turns, ask: asked.current });
    router.push(`/chat/${id}?from=altar`);
  }, [phase, id, turns, router]);

  if (me === null) return <SignInGate />;
  if (!me || !read) return <HomeSkeleton />;

  /** Whoever is chosen on the pentagram is the CoTrader the person goes to, so it becomes the default. One that is asleep can be looked at but not made it. */
  function choose(next: string) {
    setPicked({ id: next, base: agents.find((a) => a.isDefault)?.id });
    const agent = agents.find((a) => a.id === next);
    if (!agent || agent.asleep || agent.isDefault) return;
    void fetch(`/api/agent/${next}/default`, { method: "POST" })
      .then((r) => r.ok && window.dispatchEvent(new Event(AGENT_PROFILE_EVENT)))
      .catch(() => {});
  }

  function summon(words: string) {
    const content = words.trim();
    if (!content || !chosen || chosen.asleep || phase !== "circle") return;
    setDraft("");
    asked.current = { agentId: chosen.id, text: content, nonce: Date.now() };
    if (motionReduced()) return setPhase("go");
    setPhase("summoning");
    timer.current = setTimeout(() => setPhase("go"), SUMMON_MS);
  }

  const prompts = [
    { text: tc("ask1"), Icon: Wallet },
    { text: tc("ask2"), Icon: TrendingUp },
    { text: tc("ask3"), Icon: BellRing },
  ];
  const words = [...omens.map((o) => o.mark), ...(chosen ? [chosen.name] : []), "stryke.markets"];
  return (
    // Centred when the screen is taller than it needs; on a short one it starts below the space at the top and scrolls.
    <div className="flex min-h-[calc(100dvh-11rem)] flex-col justify-center pt-6 md:min-h-[calc(100dvh-8.5rem)] md:pt-8">
    <div className="grid items-start gap-8">
      <div
        className={cn("flex min-w-0 flex-col items-center gap-6 outline-1 outline-offset-8 outline-transparent outline-dashed transition-colors", over && "outline-primary")}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes(OMEN_DRAG)) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          summon(e.dataTransfer.getData(OMEN_DRAG));
        }}
      >
        <Circle agents={agents} chosen={chosen} onChoose={choose} charge={Math.min(1, draft.length / 48)} summoning={phase !== "circle"} words={words} />

        {!chosen ? (
          <div className="w-full max-w-2xl border border-border bg-secondary">
            <CadetBanner />
          </div>
        ) : (
          <>
            <div className="flex flex-col items-center gap-2 text-center">
              <h1 className="font-heading text-3xl font-bold tracking-tight text-balance sm:text-4xl">{phase !== "circle" ? t("coming", { name: chosen.name }) : <MorphText words={[t("title", { name: chosen.name }), tc("chatWith", { name: chosen.name })]} name={chosen.name} />}</h1>
              <SpotlightText text={chosen.asleep ? tc("asleepText") : t.rich("intro", { w: (c) => <IntroLink href="/wallets">{c}</IntroLink>, p: (c) => <IntroLink href="/dashboard">{c}</IntroLink>, x: (c) => <IntroLink href="/perps">{c}</IntroLink> })} copy={chosen.asleep ? undefined : t.rich("intro", { w: (c) => c, p: (c) => c, x: (c) => c })} className="max-w-md text-sm leading-relaxed text-muted-foreground text-pretty" />
              {wallets !== null && wallets > 0 && (
                <p className="text-xs text-muted-foreground tabular-nums">
                  {t("status", { wallets, alerts: status.alerts, when: status.checked === null ? t("never") : new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(-Math.max(1, Math.round((status.now - status.checked) / 60)), "minute") })}
                </p>
              )}
            </div>

            {chosen.asleep ? (
              <Link href="/agents" className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold">
                {tc("wake")}
              </Link>
            ) : (
              <form
                className="flex w-full max-w-2xl"
                onSubmit={(e) => {
                  e.preventDefault();
                  summon(draft);
                }}
              >
                <div className="cut-tl cut-corners relative min-w-0 flex-1">
                  <input ref={field} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setDraft("")} placeholder={t("placeholder", { name: chosen.name })} aria-label={t("placeholder", { name: chosen.name })} maxLength={2000} className="h-14 w-full bg-transparent pl-4 text-base [--pr:6rem] pr-(--pr) sm:[--pr:10.5rem] [mask-image:linear-gradient(to_right,transparent,#000_1rem,#000_calc(100%-var(--pr)-1.25rem),transparent_calc(100%-var(--pr)))] outline-none placeholder:text-muted-foreground" />
                  <div className="absolute inset-y-0 right-[3.25rem] w-10 sm:right-[7.5rem]">
                    <FastToggle fast={fast} onToggle={toggleFast} />
                  </div>
                  <Button type="submit" disabled={!draft.trim()} aria-label={t("send")} className={cn("group cut-both cut-nested absolute top-2 right-2 h-10 w-10 gap-0 rounded-none border-0 bg-primary p-0 text-sm font-bold text-primary-foreground hover:bg-primary disabled:opacity-40 sm:w-28", busy && "disabled:opacity-100")}>
                    <span aria-hidden className="absolute inset-px bg-[linear-gradient(135deg,var(--card)_0_50%,transparent_50%)] bg-[length:250%_250%] bg-[position:100%_100%] bg-no-repeat transition-[background-position] duration-400 ease-out [clip-path:polygon(calc(8px_-_0.41px)_0,100%_0,100%_calc(100%_-_8px_+_0.41px),calc(100%_-_8px_+_0.41px)_100%,0_100%,0_calc(8px_-_0.41px))] group-hover:bg-[position:0_0] group-focus-visible:bg-[position:0_0] group-disabled:hidden motion-reduce:transition-none" />
                    <span className="relative grid size-5 place-items-center">
                      <ArrowUpRight className={cn("absolute size-5 transition-[opacity,transform,color] duration-300 group-hover:text-primary group-focus-visible:text-primary group-disabled:text-primary-foreground motion-reduce:transition-none", busy ? "scale-50 rotate-90 opacity-0" : "scale-100 opacity-100")} aria-hidden />
                      <MarkLoader className={cn("absolute size-5 transition-[opacity,transform,color] duration-300 group-hover:text-primary motion-reduce:transition-none", busy ? "scale-100 opacity-100" : "scale-50 opacity-0")} />
                    </span>
                    <span className={cn("relative hidden overflow-hidden text-primary-foreground whitespace-nowrap transition-[max-width,opacity,color,padding] duration-300 ease-out group-hover:text-primary group-focus-visible:text-primary group-disabled:text-primary-foreground sm:inline-block motion-reduce:transition-none", busy ? "max-w-0 pl-0 opacity-0" : "max-w-20 pl-2 opacity-100")}>{t("send")}</span>
                  </Button>
                </div>
              </form>
            )}

            {!chosen.asleep && wallets === 0 && (
              <Link href="/wallets?add=1" className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold">
                <Plus className="size-4" aria-hidden /> {t("watch")}
              </Link>
            )}

            {!chosen.asleep && (
              <ScrollRow className="w-full max-w-2xl sm:flex-wrap sm:justify-center">
                {prompts.map(({ text: prompt, Icon }, n) => (
                  <div key={prompt} style={{ animationDelay: `${n * 80}ms` }} className="animate-in fade-in-0 slide-in-from-bottom-2 fill-mode-backwards duration-500 motion-reduce:animate-none">
                    <button type="button" onClick={() => summon(prompt)} className="tex-hover flex items-center gap-2 border border-border bg-secondary px-3 py-2 text-left text-sm whitespace-nowrap transition-colors hover:border-primary/50">
                      <Icon className="size-4 shrink-0 text-primary" aria-hidden />
                      {prompt}
                    </button>
                  </div>
                ))}
              </ScrollRow>
            )}

            {turns && turns.length > 0 && (
              <button type="button" onClick={() => setPhase("go")} className="inline-flex items-center gap-2 text-sm font-bold text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground">
                <History className="size-4" aria-hidden /> {t("resume")}
              </button>
            )}
          </>
        )}
      </div>

      <Omens omens={omens} wallets={wallets} onAsk={summon} className="mx-auto w-full max-w-2xl" />
    </div>
    </div>
  );
}
