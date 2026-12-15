"use client";

import { openCreateAgent } from "@/components/CreateAgent";
import Link from "next/link";
import { Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { createPortal } from "react-dom";
import { AGENT_EVENT } from "@/components/AgentChat";
import { AgentLogo } from "@/components/AgentLogo";
import type { Agent } from "@/lib/agent/profile.ts";
import { motionReduced } from "@/lib/settings.ts";
import { cn } from "@/lib/utils";

const SIZE = 400;
const MID = SIZE / 2;
const RING = 152;
const BAND = 181;
const round = (n: number) => Math.round(n * 100) / 100;
/** Where point `i` of the five is, clockwise from the bottom (the star stands upside down), with the wheel turned by `turn` degrees. */
const point = (i: number, turn = 0) => {
  const a = Math.PI / 2 + (i * Math.PI * 2) / 5 + (turn * Math.PI) / 180;
  return { x: round(MID + Math.cos(a) * RING), y: round(MID + Math.sin(a) * RING) };
};
const POINTS = Array.from({ length: 5 }, (_, i) => point(i));
/** The star in the order one stroke draws it. */
const STAR = `M${[0, 2, 4, 1, 3].map((i) => `${POINTS[i].x} ${POINTS[i].y}`).join("L")}Z`;
const INSCRIBED = 2 * Math.PI * (RING + 14);

/**
 * The summoning circle. The person's CoTraders stand on its five points (an empty point summons another), the chosen one waits in the middle, the band carries what is true
 * of their wallets right now, and the star fills with light as they type (`charge`, 0 to 1).
 */
export function Circle({ agents, chosen, onChoose, charge, summoning, words }: { agents: Agent[]; chosen: Agent | null; onChoose: (id: string) => void; charge: number; summoning: boolean; words: string[] }) {
  const t = useTranslations("summon");
  const names = agents.slice(0, 5).map((x) => x.id);
  const { turn, holder } = useWheel(Math.max(0, names.indexOf(chosen?.id ?? "")), (slot) => names[slot] && onChoose(names[slot]));
  const { clone, pull } = useClone(holder);
  const phrase = `${words.join("  ✦  ")}  ✦  `;
  // Said as many times as it takes to go all the way round by its own width (a letter of the band is 6 wide): not every browser stretches text along a curve to a length.
  const band = phrase.repeat(Math.max(1, Math.round(INSCRIBED / 6 / phrase.length)));
  return (
    <div ref={holder} className={cn("summon-circle relative mx-auto aspect-square w-[min(100%,26rem,52dvh)] min-w-[17rem] cursor-grab touch-none overflow-clip select-none active:cursor-grabbing", summoning && "summoning")}>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="size-full overflow-visible" aria-hidden>
        <defs>
          <path id="summon-band" d={`M${MID} ${MID - RING - 14}a${RING + 14} ${RING + 14} 0 1 1 -0.01 0Z`} />
          {/* The light the star gives off: a soft, wide copy of it behind the line. */}
          <filter id="summon-blur" filterUnits="userSpaceOnUse" x={0} y={0} width={SIZE} height={SIZE}>
            <feGaussianBlur stdDeviation={7} />
          </filter>
        </defs>
        <g className="summon-band">
          {/* Drawn afresh when the words change, so their places along the curve are worked out again. */}
          <text key={band} className="fill-primary/70 font-mono text-[10px]">
            <textPath href="#summon-band" textLength={round(INSCRIBED - 8)} lengthAdjust="spacing">{band}</textPath>
          </text>
        </g>
        <circle cx={MID} cy={MID} r={BAND} className="fill-none stroke-border" />
        <g transform={`rotate(${round(turn)} ${MID} ${MID})`}>
        <g className="summon-star">
          <circle cx={MID} cy={MID} r={RING} filter="url(#summon-blur)" className="summon-pulse fill-none stroke-primary" strokeWidth={4} />
          <circle cx={MID} cy={MID} r={RING} className="fill-none stroke-primary/35" />
          <path d={STAR} filter="url(#summon-blur)" className="summon-pulse fill-none stroke-primary" strokeWidth={4} />
          <path d={STAR} className="fill-none stroke-primary/45" />
          <path d={STAR} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - (summoning ? 1 : charge)} className="summon-charge summon-glow fill-none stroke-primary" strokeWidth={2} />
        </g>
        </g>
      </svg>

      <div className="absolute inset-0 grid place-items-center">
        <div className="summon-heart corners corners-on corners-move pointer-events-none relative">
          {/* Pointing at the picture sends a gleam across it, and clicking it opens the CoTrader's page. A drag still turns the wheel. */}
          {(() => {
            const picture = <AgentLogo logo={chosen?.logo} size={112} always className={cn(!chosen && "opacity-40 grayscale", chosen?.asleep && "opacity-50 grayscale")} />;
            return chosen ? (
              <Link href={`/agents/${chosen.id}`} draggable={false} aria-label={chosen.name} title={chosen.name} className="summon-gloss pointer-events-auto relative block overflow-hidden">
                {picture}
              </Link>
            ) : (
              picture
            );
          })()}
        </div>
      </div>

      {/* Each place is put where its point has got to, never turned itself: the pictures ride the wheel upright, like cars on a big wheel. */}
      <div className="pointer-events-none absolute inset-0">
      {POINTS.map((_, i) => {
        const agent = agents[i];
        const p = point(i, turn);
        const at = { left: `${(p.x / SIZE) * 100}%`, top: `${(p.y / SIZE) * 100}%` };
        const spot = "summon-spot pointer-events-auto absolute grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center border bg-background hover:scale-110";
        return agent ? (
          <button key={agent.id} type="button" data-clone style={at} onPointerDown={(e) => pull(e, agent)} onClick={() => onChoose(agent.id)} aria-pressed={agent.id === chosen?.id} aria-label={t("talkTo", { name: agent.name })} title={agent.name} className={cn(spot, agent.id === chosen?.id ? "border-primary" : "border-border hover:border-primary/60")}>
            <AgentLogo logo={agent.logo} size={36} className={cn(agent.asleep && "opacity-50 grayscale")} />
          </button>
        ) : (
          <button key={i} type="button" onClick={openCreateAgent} style={at} aria-label={t("another")} title={t("another")} className={cn(spot, "border-dashed border-border text-muted-foreground hover:border-primary hover:text-primary")}>
            <Plus className="size-4" aria-hidden />
          </button>
        );
      })}
      </div>
      {clone &&
        createPortal(
          <div aria-hidden style={{ left: clone.x, top: clone.y }} className={cn("pointer-events-none fixed z-[130] -translate-x-1/2 -translate-y-1/2 border bg-background p-1", clone.out ? "scale-125 border-primary shadow-hard" : "border-border opacity-70")}>
            <AgentLogo logo={clone.agent.logo} size={56} />
          </div>,
          document.body,
        )}
    </div>
  );
}

/** A copy of a CoTrader pulled off the wheel: it follows the pointer, and let go outside the circle it opens that CoTrader's chat. */
function useClone(wheel: React.RefObject<HTMLDivElement | null>) {
  const [clone, setClone] = useState<{ agent: Agent; x: number; y: number; out: boolean } | null>(null);
  function pull(down: React.PointerEvent<HTMLElement>, agent: Agent) {
    if (down.button !== 0) return;
    const button = down.currentTarget;
    const start = { x: down.clientX, y: down.clientY };
    let moved = false;
    const outside = (e: PointerEvent) => {
      const box = wheel.current?.getBoundingClientRect();
      return Boolean(box) && Math.hypot(e.clientX - box!.left - box!.width / 2, e.clientY - box!.top - box!.height / 2) > box!.width / 2;
    };
    const move = (e: PointerEvent) => {
      if (!moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 6) return;
      moved = true;
      setClone({ agent, x: e.clientX, y: e.clientY, out: outside(e) });
    };
    const end = (e: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      setClone(null);
      if (!moved) return;
      // The press was a pull, not a choice: the click that follows it does nothing.
      const swallow = (c: Event) => c.stopPropagation();
      button.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => button.removeEventListener("click", swallow, { capture: true }), 0);
      if (e.type === "pointerup" && outside(e)) window.dispatchEvent(new CustomEvent(AGENT_EVENT, { detail: { id: agent.id, at: { x: e.clientX, y: e.clientY } } }));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  }
  return { clone, pull };
}

/**
 * The wheel's turning. It goes to the chosen one's place (the shorter way round), follows a finger or the mouse dragged round it, or the scroll wheel while the pointer is
 * on it, and comes to rest with a place at the single point, choosing whoever stands there.
 */
function useWheel(slot: number, onSettle: (slot: number) => void) {
  const holder = useRef<HTMLDivElement>(null);
  const [turn, setTurn] = useState(-72 * slot);
  const wheel = useRef({ at: -72 * slot, goal: -72 * slot, speed: 0, frame: 0 });
  const settle = useRef(onSettle);
  useEffect(() => {
    settle.current = onSettle;
  });

  const [api] = useState(() => {
    const put = (to: number) => {
      const w = wheel.current;
      cancelAnimationFrame(w.frame);
      w.frame = w.speed = 0;
      w.at = w.goal = to;
      setTurn(to);
    };
    const step = () => {
      const w = wheel.current;
      // A spring with a little give.
      w.speed = (w.speed + (w.goal - w.at) * 0.08) * 0.78;
      w.at += w.speed;
      if (Math.abs(w.goal - w.at) < 0.05 && Math.abs(w.speed) < 0.05) return put(w.goal);
      setTurn(w.at);
      w.frame = requestAnimationFrame(step);
    };
    const go = (to: number) => {
      if (motionReduced()) return put(to);
      wheel.current.goal = to;
      if (!wheel.current.frame) wheel.current.frame = requestAnimationFrame(step);
    };
    /** To the nearest place, and choose it. */
    const rest = () => {
      const to = Math.round(wheel.current.at / 72) * 72;
      go(to);
      settle.current((((-to / 72) % 5) + 5) % 5);
    };
    return { put, go, rest };
  });

  useEffect(() => {
    const off = ((((-72 * slot - wheel.current.goal) % 360) + 540) % 360) - 180;
    if (off !== 0) api.go(wheel.current.goal + off);
  }, [slot, api]);

  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    let from: number | null = null; // the pointer's angle at its last move
    let moved = 0;
    let idle: ReturnType<typeof setTimeout>;
    const angle = (e: PointerEvent) => {
      const box = el.getBoundingClientRect();
      return (Math.atan2(e.clientY - box.top - box.height / 2, e.clientX - box.left - box.width / 2) * 180) / Math.PI;
    };
    const down = (e: PointerEvent) => {
      // A CoTrader is pulled off the wheel, it does not turn it.
      if (e.button !== 0 || (e.target as HTMLElement).closest("[data-clone]")) return;
      from = angle(e);
      moved = 0;
    };
    const move = (e: PointerEvent) => {
      if (from === null) return;
      const now = angle(e);
      const by = ((now - from + 540) % 360) - 180;
      from = now;
      moved += Math.abs(by);
      // A few degrees of travel is still a click; past that it is a drag.
      if (moved < 4) return;
      if (!el.hasPointerCapture(e.pointerId)) el.setPointerCapture(e.pointerId);
      api.put(wheel.current.at + by);
    };
    const up = () => {
      if (from === null) return;
      from = null;
      if (moved >= 4) api.rest();
    };
    const click = (e: MouseEvent) => {
      if (moved < 4) return;
      e.preventDefault();
      e.stopPropagation();
      moved = 0;
    };
    const scroll = (e: WheelEvent) => {
      e.preventDefault();
      api.put(wheel.current.at + (e.deltaY + e.deltaX) * 0.25);
      clearTimeout(idle);
      idle = setTimeout(api.rest, 160);
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("click", click, true);
    el.addEventListener("wheel", scroll, { passive: false });
    const w = wheel.current;
    return () => {
      clearTimeout(idle);
      cancelAnimationFrame(w.frame);
      w.frame = 0;
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("click", click, true);
      el.removeEventListener("wheel", scroll);
    };
  }, [api]);

  return { turn, holder };
}
