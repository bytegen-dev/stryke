"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { AgentLogo } from "@/components/AgentLogo";
import type { Agent } from "@/lib/agent/profile.ts";
import { cn } from "@/lib/utils";

const SIZE = 400;
const MID = SIZE / 2;
const RING = 152;
const BAND = 181;
const round = (n: number) => Math.round(n * 100) / 100;
/** The five points, clockwise from the top. */
const POINTS = Array.from({ length: 5 }, (_, i) => {
  const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
  return { x: round(MID + Math.cos(a) * RING), y: round(MID + Math.sin(a) * RING) };
});
/** The star in the order one stroke draws it. */
const STAR = `M${[0, 2, 4, 1, 3].map((i) => `${POINTS[i].x} ${POINTS[i].y}`).join("L")}Z`;
const INSCRIBED = 2 * Math.PI * (RING + 14);

/**
 * The summoning circle. The person's CoTraders stand on its five points (an empty point summons another), the chosen one waits in the middle, the band carries what is true
 * of their wallets right now, and the star fills with light as they type (`charge`, 0 to 1).
 */
export function Circle({ agents, chosen, onChoose, charge, summoning, words }: { agents: Agent[]; chosen: Agent | null; onChoose: (id: string) => void; charge: number; summoning: boolean; words: string[] }) {
  const t = useTranslations("summon");
  // The circle turns, the shorter way round, until the chosen one stands at the top.
  const target = -72 * Math.max(0, agents.slice(0, 5).findIndex((a) => a.id === chosen?.id));
  const [turn, setTurn] = useState(target);
  const off = ((((target - turn) % 360) + 540) % 360) - 180;
  if (off !== 0) setTurn(turn + off);
  const phrase = `${words.join("  ✦  ")}  ✦  `;
  const band = phrase.repeat(Math.max(1, Math.round(90 / phrase.length)));
  return (
    <div className={cn("summon-circle relative mx-auto overflow-clip aspect-square w-[min(100%,26rem,52dvh)] min-w-[17rem]", summoning && "summoning")}>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="size-full overflow-visible" aria-hidden>
        <defs>
          <path id="summon-band" d={`M${MID} ${MID - RING - 14}a${RING + 14} ${RING + 14} 0 1 1 -0.01 0Z`} />
        </defs>
        <g className="summon-band">
          <text className="fill-primary/70 font-mono text-[10px]" textLength={round(INSCRIBED - 8)} lengthAdjust="spacing">
            <textPath href="#summon-band">{band}</textPath>
          </text>
        </g>
        <circle cx={MID} cy={MID} r={BAND} className="fill-none stroke-border" />
        <g className="summon-turn" style={{ rotate: `${turn}deg` }}>
        <g className="summon-star">
          <circle cx={MID} cy={MID} r={RING} className="fill-none stroke-border" />
          <path d={STAR} className="fill-none stroke-primary/20" />
          <path d={STAR} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - (summoning ? 1 : charge)} className="summon-charge fill-none stroke-primary" strokeWidth={2} />
        </g>
        </g>
      </svg>

      <div className="absolute inset-0 grid place-items-center">
        <div className="summon-heart corners corners-on pointer-events-none relative">
          <AgentLogo logo={chosen?.logo} size={112} always className={cn(!chosen && "opacity-40 grayscale", chosen?.asleep && "opacity-50 grayscale")} />
        </div>
      </div>

      <div className="summon-turn pointer-events-none absolute inset-0" style={{ rotate: `${turn}deg` }}>
      {POINTS.map((p, i) => {
        const agent = agents[i];
        const at = { left: `${(p.x / SIZE) * 100}%`, top: `${(p.y / SIZE) * 100}%`, rotate: `${-turn}deg` };
        const spot = "summon-spot pointer-events-auto absolute grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center border bg-background hover:scale-110";
        return agent ? (
          <button key={agent.id} type="button" style={at} onClick={() => onChoose(agent.id)} aria-pressed={agent.id === chosen?.id} aria-label={t("talkTo", { name: agent.name })} title={agent.name} className={cn(spot, agent.id === chosen?.id ? "border-primary" : "border-border hover:border-primary/60")}>
            <AgentLogo logo={agent.logo} size={36} className={cn(agent.asleep && "opacity-50 grayscale")} />
          </button>
        ) : (
          <Link key={i} href="/agents?create=1" style={at} aria-label={t("another")} title={t("another")} className={cn(spot, "border-dashed border-border text-muted-foreground hover:border-primary hover:text-primary")}>
            <Plus className="size-4" aria-hidden />
          </Link>
        );
      })}
      </div>
    </div>
  );
}
