"use client";

/* eslint-disable @next/next/no-img-element -- the picture is a small data URL the person chose, so there is nothing to optimise */
import { useEffect, useState } from "react";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { CADET_LOGO } from "@/lib/agent/profile.ts";
import { TEMPLATE_LOGO } from "@/lib/agent/templates.ts";
import { cn } from "@/lib/utils";

/** The CoTrader's picture: a generated avatar drawn from its seed (the same blocky style as a wallet's), or the image the person uploaded. */
const FRAMES = [1, 2, 3];
/** Fired by a chat when its CoTrader starts or stops thinking: detail is `{ agentId, busy }`. */
export const AGENT_BUSY_EVENT = "replay:agent-busy";

/** Whether the CoTrader with this id is thinking right now, as its chats say. */
function useThinking(agentId?: string): boolean {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!agentId) return;
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ agentId: string; busy: boolean }>).detail;
      if (d?.agentId === agentId) setBusy(d.busy);
    };
    window.addEventListener(AGENT_BUSY_EVENT, on);
    return () => window.removeEventListener(AGENT_BUSY_EVENT, on);
  }, [agentId]);
  return Boolean(agentId) && busy;
}

/** How long Cadet holds each picture while the chat is open (ms). */
const FRAME_MS = 3500;

/** Cadet's three pictures, stacked: the one the profile names, and while `live` (the CoTrader is thinking) they take turns, fading into each other. */
export function CadetPicture({ home, live, size, fill, className }: { home: number; live: boolean; size: number; fill: boolean; className?: string }) {
  const [shown, setShown] = useState(home);
  useEffect(() => {
    if (!live || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const back = setTimeout(() => setShown(home), 0);
      return () => clearTimeout(back);
    }
    const id = setInterval(() => setShown((n) => (n % FRAMES.length) + 1), FRAME_MS);
    return () => clearInterval(id);
  }, [live, home]);
  return (
    <span style={fill ? undefined : { width: size, height: size }} className={cn("relative block shrink-0 overflow-hidden border border-border bg-background", fill && "size-full", className)}>
      {FRAMES.map((n) => (
        <img key={n} src={`/cadet/${n}.jpg`} alt="" aria-hidden draggable={false} className={cn("absolute inset-0 h-full w-full object-cover object-[50%_40%] transition-opacity duration-700", n === shown ? "opacity-100" : "opacity-0")} />
      ))}
    </span>
  );
}

export function AgentLogo({ logo, size = 32, fill = false, thinkingFor, always = false, className }: { logo?: string; size?: number; /** Cadet keeps cycling through its pictures, not only while thinking (the floating button). */ always?: boolean; /** Takes the size of the box around it instead of `size`. */ fill?: boolean; /** The id of the CoTrader this is the picture of, when it should show it is thinking: Cadet's pictures then take turns, and otherwise keep the one its profile names. */ thinkingFor?: string; className?: string }) {
  const thinking = useThinking(thinkingFor);
  if (logo && CADET_LOGO.test(logo)) return <CadetPicture home={Number(logo.slice(6))} live={thinking || always} size={size} fill={fill} className={className} />;
  // The uploaded image is wrapped in a square box that clips it, so a portrait or landscape upload
  // always renders as a square avatar. Tailwind's `img { height: auto }` preflight would otherwise
  // let a non-square image escape its frame.
  // A template's picture is a file of ours.
  const src = logo && TEMPLATE_LOGO.test(logo) ? `/cotraders/${logo.slice(4)}.jpg` : logo?.startsWith("data:image/") ? logo : null;
  if (src)
    return (
      <span style={fill ? undefined : { width: size, height: size }} className={cn("block shrink-0 overflow-hidden border border-border bg-background", fill && "size-full", className)}>
        <img src={src} alt="" aria-hidden draggable={false} className={cn("h-full w-full object-cover", src === logo && "object-[58%_center]")} />
      </span>
    );
  return <WalletAvatar address={logo?.startsWith("seed:") ? logo.slice(5) : "cotrader"} size={size} className={cn(fill && "size-full", className)} />;
}
