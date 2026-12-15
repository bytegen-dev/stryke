"use client";

import { DOCK_DROP, DOCK_MAX_ITEMS, DOCK_MOTION, dockSlot, rightDock, swallowClick, useInDock, useRightDock } from "@/lib/rightDock.ts";
import { demoOn } from "@/components/demo/demoMode";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ArrowDown, ArrowUp, BellRing, Check, ChevronDown, Copy, Eraser, GripHorizontal, Info, MoreHorizontal, PanelRight, PictureInPicture2, Pin, Reply, SquareArrowOutUpRight, TrendingUp, Upload, Wallet, X, Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSettings } from "@/components/SettingsProvider";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { usePerpsWallet } from "@/lib/perps/wallet.ts";
import { UserAvatar } from "@/components/UserAvatar";
import { useMe } from "@/components/useMe";
import { shortMint } from "@/lib/format.ts";
import { useScrollLock } from "@/components/useScrollLock";
import { badgeText } from "@/components/shell/AlertsBell";
import { clampY, DEFAULT_PLACE, DRAG_SLOP, FAB_KEY, nearestSide, readPlace, type FabPlace } from "@/lib/fabPlace.ts";
import { pushToast } from "@/lib/toasts.ts";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { DockHint, DockPanel, DockTab } from "@/components/kit/DockTab";
import { AGENT_BUSY_EVENT, AgentLogo } from "@/components/AgentLogo";
import { TypedAnswer, LiveAnswer } from "@/components/TypedAnswer";
import { blocksLength, parseMarkdown, plainDocument, plainText } from "@/lib/agent/markdown.ts";
import { Modal } from "@/components/kit/Modal";
import { ScrollRow } from "@/components/kit/ScrollRow";
import { MarkLoader } from "@/components/MarkLoader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { messageAgo, messageFull } from "@/lib/agent/messageTime.ts";
import { adapt, defaultRect, fit, MAX_PINNED, parsePinned, parseRects, resize, type Edge, type Rect, type Stored, type Viewport } from "@/lib/agent/windows.ts";
import { motionReduced } from "@/lib/settings.ts";
import { cn } from "@/lib/utils";
import { ProposalCard } from "@/components/paper/ProposalCard";
import { useJupiterWallet } from "@/components/perps/useJupiterWallet";
import { PnlCardDialog } from "@/components/PnlCardDialog";
import type { PnlCardData } from "@/lib/pnlCard.ts";
import { PAPER_TRADE_DONE_EVENT, PROPOSAL_RESULT_EVENT } from "@/lib/paper/events.ts";
import { proposalKey, tradeDoneMessage, type PaperTradeDone, type Proposal, type ProposalResult } from "@/lib/agent/paperTrade.ts";

/** The event that opens the chat from anywhere (the Agent screen, search). */
export const AGENT_EVENT = "replay:agent";
/** Told by the alerts poll when a new position has opened (detail: `{ id, mint, label }`), so the default CoTrader can offer an analysis. */
export const NEW_POSITION_EVENT = "replay:new-position";

/** A question put to a CoTrader from outside the chat (the Ask button on an alert, the floating button on a token's page): it opens the chat and sends it. */
export interface AgentAsk {
  agentId: string;
  text: string;
  nonce: number;
}

/** The question that asks for an analysis of one token. */
export const analysisAsk = (label: string, mint: string): string => `Analyse ${label} (${mint}) for me: what it is, how deep its liquidity is, how the price has moved, how my position is doing, and what is worth watching.`;

/** The question that asks about one alert: what it means, how my position is doing, and what to do about it. */
export const alertAsk = (title: string, body: string): string => `I got this alert: "${title}". ${body} What does it mean for me, how is that position doing, and what would you do about it?`;

// The CoTrader a question goes to when none is named: the default one (not asleep), shared so the alerts can offer "Ask {name}".
let defaultAgent: { id: string; name: string } | null = null;
const defaultListeners = new Set<() => void>();
function setDefaultAgent(next: { id: string; name: string } | null) {
  if (defaultAgent?.id === next?.id && defaultAgent?.name === next?.name) return;
  defaultAgent = next;
  defaultListeners.forEach((l) => l());
}
/** The default CoTrader, or null when there is none to ask. */
export function useDefaultAgent(): { id: string; name: string } | null {
  return useSyncExternalStore(
    (l) => {
      defaultListeners.add(l);
      return () => defaultListeners.delete(l);
    },
    () => defaultAgent,
    () => null,
  );
}

// Which CoTrader chats are on the screen now (a dialog or a pinned window), so the CoTraders list can switch off the Chat button of one that is already open.
let openChats: readonly string[] = [];
const openListeners = new Set<() => void>();
function setOpenChats(ids: readonly string[]) {
  if (ids.length === openChats.length && ids.every((id, i) => id === openChats[i])) return;
  openChats = ids;
  openListeners.forEach((l) => l());
}
const NO_CHATS: readonly string[] = [];

// What each CoTrader has been said in this visit, so the search can find a message. (Conversations are kept only while the app is open.)
export interface ChatLog {
  agentId: string;
  name: string;
  turns: readonly Turn[];
}
let chatLog: readonly ChatLog[] = [];
const logListeners = new Set<() => void>();
function setChatLog(log: readonly ChatLog[]) {
  chatLog = log;
  logListeners.forEach((l) => l());
}
const NO_LOG: readonly ChatLog[] = [];
/** The conversations had so far, one for each CoTrader that has been talked to. */
export function useChatLog(): readonly ChatLog[] {
  return useSyncExternalStore(
    (l) => {
      logListeners.add(l);
      return () => logListeners.delete(l);
    },
    () => chatLog,
    () => NO_LOG,
  );
}
/** The ids of the CoTraders whose chat is on the screen. */
export function useOpenChats(): readonly string[] {
  return useSyncExternalStore(
    (l) => {
      openListeners.add(l);
      return () => openListeners.delete(l);
    },
    () => openChats,
    () => NO_CHATS,
  );
}
/** Asks the Chat connection card on the Agents screen to open and light up (from "Set up chat" there, and from the link under a chat that could not answer). */
export const CONNECTION_EVENT = "replay:agent-connection";
/** Sent when the profile is saved, so the button and the panel pick up the new name and picture. */
export const AGENT_PROFILE_EVENT = "replay:agent-profile";

export interface Turn {
  role: "user" | "assistant";
  content: string;
  /** What it looked at to answer, for a small line under the answer. */
  looked?: string[];
  /** Paper trades it suggested, shown under the answer with a button to review each. */
  proposals?: Proposal[];
  /** How each of those ended, in the same order: placed, closed without placing, or null while it waits. */
  results?: (ProposalResult | null)[];
  failed?: boolean;
  /** When the answer arrived (ms), so it can be typed in from the right place. */
  at?: number;
  /** A failed answer that connecting an account fixes: the link under it says which. */
  setup?: "connect" | "reconnect" | "model";
  /** The earlier message this one replies to (a short quote of it), so the CoTrader knows which one the person means. */
  replyTo?: Quote;
  /** A trade made through the CoTrader that has closed: its P&L card, to share from the chat. */
  card?: PnlCardData;
  /** An offer the CoTrader made on its own (an analysis of a new position): Yes and No under it until one is chosen. */
  offer?: { mint: string; label: string; answered?: "yes" | "no" };
}

/** A short quote of an earlier message: who said it, and the start of it in plain text. */
export interface Quote {
  from: "user" | "assistant";
  text: string;
}

/** How far from the bottom the conversation can be scrolled and still count as being at the end, and how far before the "Latest" button shows. */
const AT_END = 80;
const SHOW_LATEST = 160;

/** The time now, in milliseconds (the page asks through this when an answer arrives). */
const clock = () => Date.now();
/** The alerts a CoTrader has already offered an analysis for, kept in this browser so a reload does not offer them again. */
const OFFERED_KEY = "replay:offered-alerts";
const NONE: Turn[] = [];

/** A CoTrader as the chat needs it. */
interface Mine {
  id: string;
  name: string;
  logo: string;
  isDefault: boolean;
  asleep?: boolean;
}
const FAST_KEY = "stryke.agent.fast";
const FAST_EVENT = "stryke:agent-fast";
const onFastChange = (cb: () => void) => {
  window.addEventListener(FAST_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(FAST_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
};
/** Fast mode: shorter answers with less thinking. Kept on this device, and the same wherever a question is typed. */
export function useFastMode(): [boolean, () => void] {
  const fast = useSyncExternalStore(onFastChange, () => localStorage.getItem(FAST_KEY) === "1", () => false);
  const toggle = () => {
    localStorage.setItem(FAST_KEY, fast ? "0" : "1");
    window.dispatchEvent(new Event(FAST_EVENT));
  };
  return [fast, toggle];
}

/** The lightning button inside the right end of a question box. */
export function FastToggle({ fast, onToggle }: { fast: boolean; onToggle: () => void }) {
  const t = useTranslations("chat");
  return (
    <TooltipProvider delayDuration={100}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={onToggle}
            aria-pressed={fast}
            aria-label={fast ? t("fastOn") : t("fastOff")}
            className={cn("absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", fast ? "text-primary" : "text-muted-foreground hover:text-foreground")}
          >
            <Zap className={cn("size-4", fast && "fill-current")} aria-hidden />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" className="z-[120]">
          {fast ? t("fastTipOn") : t("fastTipOff")}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

/** What a CoTrader can look at to answer; each has its name in the messages under `chat.looked`. */
const LOOKED = new Set(["list_wallets", "get_positions", "get_trades", "get_alerts", "get_token", "get_paper_account", "get_paper_perps", "get_perps", "get_copy_trading", "get_top_traders", "get_trader", "get_perp_market", "analyze_market", "get_news", "get_predict_markets", "recall_journal", "get_wallet", "trade_with_wallet", "get_autopilot"]);

/** How long a suggested order can still be reviewed: after this the price it was made at is stale. */
const ORDER_LASTS = 60 * 60_000;

/**
 * The conversation itself: the answers so far, what it is doing, and the box to ask in. The panel and the window of its own both use it, so they read and behave the
 * same. The turns live with whoever holds this, so the panel can keep one conversation for each CoTrader.
 */
export function ChatThread({ agentId, name, logo, turns, onTurns, text, onText, left, onLeft, onReply, onSetup, ask, onAsked }: { agentId: string; name: string; /** The CoTrader's picture, shown at the start of the chat and beside what it says. */ logo?: string; turns: Turn[]; onTurns: (turns: Turn[]) => void; /** What is typed in the box and not sent yet, held by the caller so it survives closing the chat. */ text: string; onText: (text: string) => void; left: number | null; onLeft: (left: number) => void; /** Told when an answer has arrived, so the caller can say so if the chat is no longer on screen. */ onReply?: (reply: string) => void; /** Takes the person to where an account is connected, from the link under an answer that failed for want of one. */ onSetup?: () => void; /** A question to send as soon as the chat is ready (from outside the chat). */ ask?: AgentAsk | null; /** Told when `ask` has been taken, so it is not sent twice. */ onAsked?: () => void }) {
  const me = useMe();
  const t = useTranslations("chat");
  // The same texts under a second name: inside the list of messages `t` is the message being drawn.
  const tc = t;
  const cm = useTranslations("common");
  const lookedAt = (names: string[]) => [...new Set(names.map((l) => tc(LOOKED.has(l) ? `looked.${l}` : "looked.other")))].join(", ");
  const asks = [{ text: tc("ask1"), Icon: Wallet }, { text: tc("ask2"), Icon: TrendingUp }, { text: tc("ask3"), Icon: BellRing }];
  const msgAgo = (at: number, now: number) => {
    const s = Math.max(0, Math.floor((now - at) / 1000));
    if (s < 30) return tc("justNow");
    if (s < 60) return tc("secs30");
    if (s < 3600) return tc("minsAgo", { count: Math.floor(s / 60) });
    if (s < 6 * 3600) return tc("hoursAgo", { count: Math.floor(s / 3600) });
    return messageAgo(at, now);
  };
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    window.dispatchEvent(new CustomEvent(AGENT_BUSY_EVENT, { detail: { agentId, busy } }));
    return () => void window.dispatchEvent(new CustomEvent(AGENT_BUSY_EVENT, { detail: { agentId, busy: false } }));
  }, [agentId, busy]);
  // The answer as it forms (empty until its first words), and what it is looking at while it looks something up.
  const [live, setLive] = useState("");
  const [looking, setLooking] = useState<string[]>([]);
  const liveSeen = useRef(false);
  const typed = useRef(0); // how much of the arriving answer is on the screen
  const onShown = useCallback((count: number) => void (typed.current = count), []);
  const { settings: { shareName } } = useSettings();
  // The paper perps the CoTrader reads are those of the EVM wallet they are traded with on this device.
  const { evmWallets, paperSigner } = useSigningWallet();
  const demoWallet = paperSigner?.address ?? null;
  const [perpsWallet] = usePerpsWallet(evmWallets);
  const { address: liveWallet } = useJupiterWallet();
  const [replyTo, setReplyTo] = useState<Quote | null>(null);
  const [away, setAway] = useState(false);
  // The message just copied (its place in the conversation), for the check mark that says so.
  const [copied, setCopied] = useState<number | null>(null);
  const [sharing, setSharing] = useState<PnlCardData | null>(null);
  // The relative time under each message is refreshed every 15 seconds.
  const [tick, setTick] = useState(() => clock());
  useEffect(() => {
    const id = setInterval(() => setTick(clock()), 15_000);
    return () => clearInterval(id);
  }, []);
  const [fast, toggleFast] = useFastMode();
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const lastAsk = useRef(0);
  // Whether the conversation is at its end: new words keep it in view then, and leave the person alone when they have scrolled up to read.
  const atEnd = useRef(true);

  // While the page glides to the end after a press on "Latest message", the scroll events it causes must not bring the button back.
  const lastTop = useRef(0);
  // When the person last moved the conversation themselves (wheel, touch or keys): a scroll the page makes by itself as an answer grows is not theirs.
  const touched = useRef(0);
  const touch = () => (touched.current = Date.now());
  const gliding = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toEnd = (smooth = false) => {
    atEnd.current = true;
    setAway(false);
    if (smooth) {
      if (gliding.current) clearTimeout(gliding.current);
      gliding.current = setTimeout(() => (gliding.current = null), 900);
    }
    end.current?.scrollIntoView({ block: "end", behavior: smooth ? "smooth" : "auto" });
  };
  const follow = () => {
    if (atEnd.current) end.current?.scrollIntoView({ block: "end" });
  };

  useEffect(() => {
    if (atEnd.current) end.current?.scrollIntoView({ block: "end" });
  }, [turns, busy, live]);

  // A question put from outside (the Ask button on an alert) is sent once, as soon as the chat is ready for it.
  useEffect(() => {
    if (!ask || ask.agentId !== agentId || ask.nonce === lastAsk.current || busy) return;
    lastAsk.current = ask.nonce;
    onAsked?.();
    void send(ask.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `send` is rebuilt on every render; this runs once for each question
  }, [ask, agentId, busy]);

  /** Copies one message as text to paste: an answer without its formatting marks, what the person typed as typed. */
  async function copy(i: number, t: Turn) {
    const text = t.role === "assistant" ? plainDocument(parseMarkdown(t.content)) : t.content;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Where the clipboard is not open to the page, an old way that works from a press.
      const box = document.createElement("textarea");
      box.value = text;
      box.style.position = "fixed";
      box.style.opacity = "0";
      document.body.appendChild(box);
      box.select();
      document.execCommand("copy");
      box.remove();
    }
    setCopied(i);
    setTimeout(() => setCopied((c) => (c === i ? null : c)), 1500);
  }

  /** Starts a reply to one earlier message: a short plain-text quote of it goes above the box, and goes with the next message. */
  function startReply(t: Turn) {
    const text = (t.role === "assistant" ? plainText(parseMarkdown(t.content)) : t.content).replace(/\s+/g, " ").trim().slice(0, 300);
    setReplyTo({ from: t.role, text });
    input.current?.focus();
  }

  /** Answers an offer the CoTrader made: Yes asks for the analysis, No just closes the offer. */
  function answerOffer(i: number, yes: boolean) {
    const t = turns[i];
    if (!t?.offer || t.offer.answered) return;
    const marked = turns.map((x, n) => (n === i ? { ...x, offer: { ...x.offer!, answered: yes ? ("yes" as const) : ("no" as const) } } : x));
    if (!yes) return onTurns(marked);
    void send(analysisAsk(t.offer.label, t.offer.mint), marked);
  }

  async function send(message: string, base: Turn[] = turns) {
    const content = message.trim();
    if (!content || busy) return;
    const quote = replyTo ?? undefined;
    const next: Turn[] = [...base, { role: "user", content, at: clock(), ...(quote ? { replyTo: quote } : {}) }];
    atEnd.current = true;
    onTurns(next);
    onText("");
    setReplyTo(null);
    setBusy(true);
    try {
      const res = await fetch("/api/agent/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ agentId, shareName, stream: true, ...(fast ? { fast: true } : {}), ...(perpsWallet ? { perpsWallet } : {}), ...(demoWallet ? { demoWallet } : {}), ...(demoOn() ? { demo: true } : {}), ...(liveWallet ? { liveWallet } : {}), messages: next.filter((t) => !t.failed).map(({ role, content: c, replyTo: q }) => (q ? { role, content: c, replyTo: q } : { role, content: c })) }) });
      type Answer = { reply?: string; looked?: string[]; proposals?: Proposal[]; left?: number; error?: string; setup?: string };
      let j: Answer;
      if (res.ok && res.body && (res.headers.get("content-type") ?? "").includes("ndjson")) {
        // The answer arrives a line at a time: its words as they form, then the whole of it.
        let end: Answer | null = null;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        const take = (line: string) => {
          if (!line.trim()) return;
          const e = JSON.parse(line) as { t: string; d?: string; names?: string[] } & Answer;
          if (e.t === "delta") {
            if (!liveSeen.current) typed.current = 0;
            liveSeen.current = true;
            setLive((x) => x + (e.d ?? ""));
          } else if (e.t === "reset") {
            liveSeen.current = false;
            setLive("");
          }
          else if (e.t === "tools") setLooking(e.names ?? []);
          else if (e.t === "done" || e.t === "error") end = e;
        };
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          lines.forEach(take);
        }
        take(buffer);
        if (!end) throw new Error("the answer stopped half way");
        j = end;
      } else {
        j = (await res.json().catch(() => ({}))) as Answer;
      }
      // Words that were already shown as they came are not typed in a second time.
      const streamed = liveSeen.current;
      if (typeof j.left === "number") onLeft(j.left);
      if (res.ok && j.reply) {
        // The finished answer takes over only once the typing has reached its end (or after a few seconds, if the chat is not being drawn).
        if (streamed) {
          setLive(j.reply);
          const length = blocksLength(parseMarkdown(j.reply));
          for (const from = Date.now(); typed.current < length && Date.now() - from < 5_000; ) await new Promise((r) => setTimeout(r, 60));
        }
        onTurns([...next, { role: "assistant", content: j.reply, looked: j.looked, ...(j.proposals?.length ? { proposals: j.proposals } : {}), at: streamed ? clock() - 2_000 : clock() }]);
        onReply?.(j.reply);
      }
      else onTurns([...next, { role: "assistant", content: j.error ?? tc("unreachable"), failed: true, setup: j.setup === "connect" || j.setup === "reconnect" || j.setup === "model" ? j.setup : undefined }]);
    } catch {
      onTurns([...next, { role: "assistant", content: tc("unreachable"), failed: true }]);
    } finally {
      liveSeen.current = false;
      setLive("");
      setLooking([]);
      setBusy(false);
    }
  }

  return (
    <>
      <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        onWheel={touch}
        onTouchMove={touch}
        onPointerDown={touch}
        onScroll={(e) => {
          const el = e.currentTarget;
          const gap = el.scrollHeight - el.scrollTop - el.clientHeight;
          if (gliding.current) {
            if (gap < AT_END) {
              clearTimeout(gliding.current);
              gliding.current = null;
            }
            return;
          }
          // Only the person scrolling up takes the conversation off its end. A scroll the browser makes itself (the page getting shorter when the status line goes) leaves it as it was.
          const up = el.scrollTop < lastTop.current - 1 && Date.now() - touched.current < 400;
          lastTop.current = el.scrollTop;
          if (gap < AT_END) atEnd.current = true;
          else if (up) atEnd.current = false;
          setAway(!atEnd.current && gap > SHOW_LATEST);
        }}
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 py-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {turns.length === 0 ? (
          // Nothing said yet: who you are talking to, large, and a few things to ask, at the bottom by the box they would be typed in.
          <div className="flex flex-1 flex-col justify-end gap-5">
            <div className="flex flex-1 flex-col items-center justify-center gap-3 py-2 text-center">
              <div className="corners corners-on corners-move w-fit">
                <AgentLogo logo={logo} size={112} always />
              </div>
              <p className="font-heading text-2xl font-medium tracking-tight">{tc("hello", { name })}</p>
              <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">{tc("intro", { name })}</p>
            </div>
            <div className="flex flex-col border border-border">
              {asks.map(({ text: ask, Icon }, n) => (
                <button key={ask} type="button" onClick={() => void send(ask)} style={{ animationDelay: `${n * 70}ms` }} className="group/ask flex w-full items-center gap-3 border-b border-border px-3 py-3 text-left text-sm transition-colors animate-in fade-in-0 slide-in-from-bottom-2 fill-mode-backwards last:border-b-0 hover:bg-primary/10 motion-reduce:animate-none">
                  <Icon className="size-4 shrink-0 text-primary" aria-hidden />
                  <span className="min-w-0 flex-1">{ask}</span>
                  <ArrowUp className="size-4 shrink-0 rotate-45 text-muted-foreground transition-colors group-hover/ask:text-primary" aria-hidden />
                </button>
              ))}
            </div>
          </div>
        ) : (
          turns.map((t, i) => (
            <div key={i} className={cn("flex max-w-[92%] shrink-0 gap-2 animate-in fade-in-0 slide-in-from-bottom-2 motion-reduce:animate-none", t.role === "user" ? "self-end" : "self-start")}>
            {t.role === "assistant" && <AgentLogo logo={logo} size={28} />}
            <div className={cn("group/msg flex min-w-0 flex-col gap-1", t.role === "user" && "items-end")}>
              {/* What the person typed is shown as typed; an answer has its formatting drawn (bold, lists and so on), and an error is plain. */}
              <div className={cn("break-words border px-3 py-2 text-sm leading-relaxed", t.role === "user" ? "whitespace-pre-wrap border-primary/40 bg-primary/20" : t.failed ? "whitespace-pre-wrap border-destructive/50 bg-destructive/10" : "border-border border-l-2 border-l-primary bg-secondary")}>
                {t.replyTo && <div className="mb-1.5 line-clamp-2 border-l-2 border-primary/60 pl-2 text-xs text-muted-foreground">{t.replyTo.text}</div>}
                {t.role === "assistant" && !t.failed ? <TypedAnswer text={t.content} at={t.at ?? 0} onGrow={follow} /> : t.content}
              </div>
              {t.offer && !t.offer.answered && i === turns.length - 1 && !busy && (
                <div className="flex items-center gap-2 px-1">
                  <button type="button" onClick={() => answerOffer(i, true)} className="inline-flex h-8 items-center border border-primary bg-primary px-4 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90">
                    {tc("yes")}
                  </button>
                  <button type="button" onClick={() => answerOffer(i, false)} className="inline-flex h-8 items-center border border-border px-4 text-sm font-bold text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">
                    {tc("no")}
                  </button>
                </div>
              )}
              {t.proposals?.map((p, n) => <ProposalCard key={JSON.stringify(p)} proposal={p} agentId={agentId} result={t.results?.[n] ?? null} expired={!!t.at && tick - t.at > ORDER_LASTS} />)}
              {t.card && (
                <button type="button" onClick={() => setSharing(t.card ?? null)} className="inline-flex h-8 w-fit items-center gap-1.5 border border-border px-3 text-xs font-bold text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">
                  <Upload className="size-3.5" aria-hidden /> {tc("shareCard")}
                </button>
              )}
              {t.setup && onSetup && (
                <button type="button" onClick={onSetup} className="w-fit px-1 text-sm font-bold text-primary underline-offset-4 hover:underline">
                  {t.setup === "connect" ? tc("setupConnect") : t.setup === "model" ? tc("setupModel") : tc("setupReconnect")}
                </button>
              )}
              {/* Under each message, a row that shows while the message is pointed at (or has focus; on a touch screen, which has no pointing, always): what it looked at to answer, and the way to reply to it or copy it. The row keeps its place when it is not shown, so nothing moves. */}
              {!t.failed && (
                <div className={cn("flex px-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover/msg:opacity-100 [@media(hover:none)]:opacity-100", t.role === "user" && "justify-end")}>
                  {/* One line, whatever the width: when it does not fit it scrolls sideways (a mouse resting near an edge scrolls it), and only the edge with more to see is faded. */}
                  <ScrollRow hoverScroll label={tc("aboutMessage")} className="w-fit max-w-full cursor-default gap-3">
                  {t.looked && t.looked.length > 0 && (
                    <Tip text={tc("lookedAt", { what: lookedAt(t.looked) })}>
                      <button type="button" aria-label={tc("lookedAt", { what: lookedAt(t.looked) })} className="inline-flex items-center text-muted-foreground transition-colors hover:text-foreground">
                        <Info className="size-3.5" aria-hidden />
                      </button>
                    </Tip>
                  )}
                  {t.at !== undefined && t.at > 0 && (
                    <Tip text={messageFull(t.at)}>
                      <span tabIndex={0} className="whitespace-nowrap text-xs text-muted-foreground">{msgAgo(t.at, tick)}</span>
                    </Tip>
                  )}
                    <button type="button" onClick={() => startReply(t)} aria-label={t.role === "assistant" ? tc("replyAnswer") : tc("replyMessage")} className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground">
                      <Reply className="size-3.5" aria-hidden /> {tc("reply")}
                    </button>
                    <button type="button" onClick={() => void copy(i, t)} aria-label={t.role === "assistant" ? tc("copyAnswer") : tc("copyMessage")} className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground">
                      {copied === i ? <Check className="size-3.5 text-primary" aria-hidden /> : <Copy className="size-3.5" aria-hidden />} {copied === i ? cm("copied") : cm("copy")}
                    </button>
                  </ScrollRow>
                </div>
              )}
            </div>
            {t.role === "user" && me && <UserAvatar wallet={me.account.wallet} avatar={me.account.avatar} size={28} />}
            </div>
          ))
        )}
        {busy && live && (
          <div className="flex max-w-[92%] shrink-0 gap-2 self-start">
            <AgentLogo logo={logo} size={28} />
            <div className="min-w-0 break-words border border-l-2 border-border border-l-primary bg-secondary px-3 py-2 text-sm leading-relaxed">
              <LiveAnswer text={live} onShown={onShown} onGrow={follow} />
            </div>
          </div>
        )}
        {busy && !live && (
          <div className="flex shrink-0 items-center gap-2 self-start animate-in fade-in-0 motion-reduce:animate-none">
            <AgentLogo logo={logo} size={28} always />
            <p className="flex items-center gap-2 border border-border bg-secondary px-3 py-2 text-xs text-muted-foreground" role="status">
              <MarkLoader className="size-4" /> {looking.length > 0 ? tc("lookingAt", { name, what: lookedAt(looking) }) : tc("thinking", { name })}
            </p>
          </div>
        )}
        <div ref={end} />
      </div>
      {/* Shown when the person has scrolled up from the end: one press takes them back to the newest message. */}
      <button
        type="button"
        onClick={() => toEnd(true)}
        tabIndex={away ? 0 : -1}
        aria-hidden={!away}
        className={cn("absolute bottom-3 left-1/2 inline-flex h-8 -translate-x-1/2 items-center gap-1.5 border border-primary/60 bg-card px-3 text-xs font-bold text-primary transition-[opacity,translate] duration-200", away ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-2 opacity-0")}
      >
        <ArrowDown className="size-3.5" aria-hidden /> {t("latestMessage")}
      </button>
      </div>

      <form
        className="border-t border-border p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send(text);
        }}
      >
        {replyTo && (
          <div className="mb-2 flex items-start gap-2 border-l-2 border-primary/60 bg-secondary px-3 py-2 text-xs">
            <div className="min-w-0 flex-1">
              <p className="font-bold">{replyTo.from === "assistant" ? tc("replyingToAnswer", { name }) : tc("replyingToYours")}</p>
              <p className="line-clamp-2 text-muted-foreground">{replyTo.text}</p>
            </div>
            <button type="button" onClick={() => setReplyTo(null)} aria-label={tc("cancelReply")} className="grid size-6 shrink-0 place-items-center text-muted-foreground transition-colors hover:text-foreground">
              <X className="size-4" aria-hidden />
            </button>
          </div>
        )}
        {/* The box and the button meet with no gap, as in Replay's forms. */}
        <div className="flex">
          <div className="cut-tl relative h-11 min-w-0 flex-1">
            <Input ref={input} value={text} onChange={(e) => onText(e.target.value)} placeholder={tc("placeholder")} aria-label={tc("yourMessage")} maxLength={2000} autoFocus className="h-full w-full rounded-none border-0 bg-transparent pr-11 pl-3 text-sm shadow-none focus-visible:ring-0" />
            <FastToggle fast={fast} onToggle={toggleFast} />
          </div>
          <Button type="submit" disabled={busy || !text.trim() || left === 0} className="cut-br cut-primary h-11 shrink-0 rounded-none border-0 px-5 text-sm font-bold text-primary-foreground">
            {tc("send")}
          </Button>
        </div>
      </form>
      <PnlCardDialog card={sharing} onClose={() => setSharing(null)} />
    </>
  );
}


/** Where each CoTrader's chat window was last put and how big it was made, kept in this browser. */
const RECTS_KEY = "replay:agent-rects";
/** Which chats are pinned to the screen, kept in this browser so they are still there after a reload. */
const PINNED_KEY = "replay:agent-pinned";
/** The chat docked as a sidebar on the right (wide screens), kept in this browser. */
/** How wide the docked chat is, and how much room the page leaves for it. */
/** The page shrinks to make room for the docked chat only while what is left stays this wide (px); on a narrower screen the chat floats over the right edge instead, since the screens lay themselves out by the window's width and would be squeezed. */
/** Below this width (px) the header's buttons go into a menu. */
const COMPACT_BELOW = 380;
function readPinned(): string[] {
  try {
    return parsePinned(JSON.parse(localStorage.getItem(PINNED_KEY) ?? "null"));
  } catch {
    return [];
  }
}

function readRects(): Record<string, Stored> {
  try {
    return parseRects(JSON.parse(localStorage.getItem(RECTS_KEY) ?? "null"));
  } catch {
    return {};
  }
}

const viewport = (): Viewport => ({ w: window.innerWidth, h: window.innerHeight });

/** The thin strips along the edges and the corners of a window that are taken hold of to resize it. */
const HANDLES: { edge: Edge; className: string }[] = [
  { edge: "n", className: "inset-x-3 -top-1 h-2 cursor-ns-resize" },
  { edge: "s", className: "inset-x-3 -bottom-1 h-2 cursor-ns-resize" },
  { edge: "w", className: "inset-y-3 -left-1 w-2 cursor-ew-resize" },
  { edge: "e", className: "inset-y-3 -right-1 w-2 cursor-ew-resize" },
  { edge: "nw", className: "-left-1 -top-1 size-3 cursor-nwse-resize" },
  { edge: "ne", className: "-right-1 -top-1 size-3 cursor-nesw-resize" },
  { edge: "sw", className: "-bottom-1 -left-1 size-3 cursor-nesw-resize" },
  { edge: "se", className: "-bottom-1 -right-1 size-3 cursor-nwse-resize" },
];

interface WindowProps {
  agent: Mine;
  /** Every CoTrader that can be talked to, for the switcher in a window that is not pinned. */
  agents: Mine[];
  /** A dialog over a dimmed page (not pinned). */
  modal: boolean;
  /** A wide screen: windows can be dragged, resized and pinned. A phone gets a sheet. */
  wide: boolean;
  rect: Rect;
  z: number;
  pinned: boolean;
  /** The chat is in the right sidebar: fixed to the right edge in its slice of it, not resized but for the sidebar's width. */
  docked: boolean;
  /** How wide the docked chat is, and the way to change it (`commit` when the drag is over). */
  /** The docked chat is folded away to a small tab at the edge. */
  collapsed: boolean;
  /** Its slice of the sidebar, when it is there. */
  slot: { top: string; height: string; ruled: boolean; open: boolean } | null;
  dockWidth: number;
  /** The screen is wide enough to dock a chat. */
  canDock: boolean;
  /** Into the sidebar or out of it; `at` is where a docked chat was let go after being dragged out. */
  onDock: (at?: { x: number; y: number }) => void;
  /** Dim the window while the pointer is off it and nothing in it has focus (a pinned window, when the person has asked for it). */
  fade: boolean;
  /** How visible it is while faded, 0 to 1. */
  fadeLevel: number;
  canPin: boolean;
  turns: Turn[];
  draft: string;
  left: number | null;
  attachPanel: (el: HTMLDivElement | null) => void;
  onRect: (rect: Rect, commit: boolean) => void;
  onRaise: () => void;
  onPin: () => void;
  onClose: () => void;
  onChoose: (id: string) => void;
  onTurns: (turns: Turn[]) => void;
  onText: (text: string) => void;
  onLeft: (left: number) => void;
  onReply: (reply: string) => void;
  onSetup: () => void;
  /** A question waiting to be sent in this chat, and how to say it has been taken. */
  ask: AgentAsk | null;
  onAsked: () => void;
  onClear: () => void;
  onExpand: () => void;
}

/** A tooltip for an icon in a window's header: above the window (a window sits over the page), and on a wrapper so it also shows on a disabled button. */
function Tip({ text, children }: { text: string; children: React.ReactNode }) {
  return (
    <TooltipProvider delayDuration={100}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex">{children}</span>
        </TooltipTrigger>
        <TooltipContent side="bottom" className="z-[120]">
          {text}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

/**
 * One CoTrader's chat in its frame: the header (who is talking, and the buttons to pin, clear, open in a tab and close), the conversation, and on a wide screen the strips
 * to drag and resize it. The same window is a dialog over the dimmed page until it is pinned, and then stays on the screen over the page without dimming it, so the app can
 * be used while it is open. Its place and size come from, and go back to, the one that holds the windows.
 */
function ChatWindow({ agent, agents, modal, wide, rect, z, pinned, docked, collapsed, slot, dockWidth, canDock, onDock, fade, fadeLevel, canPin, turns, draft, left, attachPanel, onRect, onRaise, onPin, onClose, onChoose, onTurns, onText, onLeft, onReply, onSetup, ask, onAsked, onClear, onExpand }: WindowProps) {
  const tc = useTranslations("chat");
  const cm = useTranslations("common");
  const [switching, setSwitching] = useState(false);
  // A drag or a resize in progress: what was taken hold of, where the pointer was, and the window then. The new size and place are worked out from these, not from the last one.
  const gesture = useRef<{ kind: "move" | Edge; px: number; py: number; start: Rect; last: Rect } | null>(null);

  /** A window held at the right side lands in the sidebar; a docked one dragged out of it floats again. */
  const [docking, setDocking] = useState(false);
  const pulled = useRef<{ x: number; y: number } | null>(null);
  const begin = (kind: "move" | Edge, e: React.PointerEvent<HTMLElement>) => {
    if (!wide || e.button !== 0) return;
    if (docked) {
      if (kind !== "move" || (e.target as HTMLElement).closest("button")) return;
      pulled.current = { x: e.clientX, y: e.clientY };
      e.currentTarget.setPointerCapture?.(e.pointerId);
      return;
    }
    if (kind === "move" && (e.target as HTMLElement).closest("button")) return;
    gesture.current = { kind, px: e.clientX, py: e.clientY, start: rect, last: rect };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* a pointer that is not held (a test, a pen lifted): the gesture still follows the moves it is sent */
    }
    e.stopPropagation();
    onRaise();
  };
  const track = (e: React.PointerEvent<HTMLElement>) => {
    // In the panel, a header dragged up or down changes the order.
    if (pulled.current && e.clientX > window.innerWidth - dockWidth && Math.abs(e.clientY - pulled.current.y) > 8) rightDock.reorder(agent.id, e.clientY);
    if (gesture.current?.kind === "move") {
      const near = canDock && e.clientX > window.innerWidth - DOCK_DROP;
      setDocking(near);
      // A folded panel opens to take it.
      if (near) rightDock.setFolded(false);
    }
    const g = gesture.current;
    if (!g) return;
    const dx = e.clientX - g.px;
    const dy = e.clientY - g.py;
    g.last = g.kind === "move" ? fit({ ...g.start, x: g.start.x + dx, y: g.start.y + dy }, viewport()) : resize(g.kind, g.start, dx, dy, viewport());
    onRect(g.last, false);
  };
  const finish = (e: React.PointerEvent<HTMLElement>) => {
    const from = pulled.current;
    pulled.current = null;
    if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > 8) swallowClick();
    if (from && e.type === "pointerup" && e.clientX < window.innerWidth - dockWidth && Math.hypot(e.clientX - from.x, e.clientY - from.y) > 40) return onDock({ x: e.clientX, y: e.clientY });
    const g = gesture.current;
    gesture.current = null;
    setDocking(false);
    if (!g) return;
    if (g.kind === "move" && canDock && e.type === "pointerup" && e.clientX > window.innerWidth - DOCK_DROP) return onDock();
    onRect(g.last, true);
  };

  const iconButton = "grid size-8 shrink-0 place-items-center text-muted-foreground transition-colors hover:text-foreground";
  // In a narrow window the header has no room for the buttons: they go into a menu (the close button stays).
  const header = useRef<HTMLDivElement>(null);
  const rootEl = useRef<HTMLDivElement | null>(null);
  const [compact, setCompact] = useState(false);
  const [menu, setMenu] = useState(false);
  const [clearing, setClearing] = useState(false);
  useEffect(() => {
    const el = header.current;
    if (!el) return;
    const measure = () => setCompact(el.clientWidth < COMPACT_BELOW);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const actions: { key: string; label: string; tip: string; Icon: typeof Pin; run: () => void; disabled?: boolean; on?: boolean; fill?: boolean }[] = [
    ...(wide && !docked ? [{ key: "pin", label: pinned ? tc("unpin") : tc("pin"), tip: pinned ? tc("unpinTip") : canPin ? tc("pinTip") : tc("pinFull", { max: MAX_PINNED }), Icon: Pin, run: onPin, disabled: !pinned && !canPin, on: pinned, fill: pinned }] : []),
    ...(turns.length > 0 ? [{ key: "clear", label: tc("clear"), tip: tc("clear"), Icon: Eraser, run: () => setClearing(true) }] : []),
    ...(canDock ? [{ key: "dock", label: docked ? tc("undock") : tc("dock"), tip: docked ? tc("undockTip") : tc("dockTip"), Icon: docked ? PictureInPicture2 : PanelRight, run: onDock, on: docked }] : []),
    { key: "expand", label: tc("newWindow"), tip: tc("newWindow"), Icon: SquareArrowOutUpRight, run: onExpand },
  ];
  return (
    <div
      ref={(el) => {
        rootEl.current = el;
        attachPanel(el);
      }}
      role="dialog"
      data-docked={docked || undefined}
      data-dock-id={docked ? agent.id : undefined}
      onClickCapture={slot && !slot.open ? () => rightDock.expand(agent.id) : undefined}
      aria-modal={modal || undefined}
      aria-label={tc("chatWith", { name: agent.name })}
      onPointerDownCapture={onRaise}
      inert={docked && collapsed ? true : undefined}
      style={docked ? { zIndex: z, width: dockWidth, ...slot, translate: collapsed ? "100%" : undefined } : wide ? { left: rect.x, top: rect.y, width: rect.w, height: rect.h, zIndex: z, ...(fade ? ({ "--fade": fadeLevel } as React.CSSProperties) : {}) } : undefined}
      className={cn("fixed flex flex-col", docked ? cn("right-0 overflow-clip", DOCK_MOTION, slot?.ruled && "border-t border-border") : "border border-primary/15 bg-card/45 backdrop-blur-xl backdrop-saturate-150", fade && "opacity-(--fade) transition-opacity duration-150 hover:opacity-100 focus-within:opacity-100 motion-reduce:transition-none", !wide && "inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] top-[calc(5rem+env(safe-area-inset-top))] z-[81]")}
    >
      {/* The corner marks, on a layer of their own: the window is already placed, and .corners would place it again. */}
      {!docked && (
        <span aria-hidden className="pointer-events-none absolute inset-0 z-10">
          <span className="corners corners-on block size-full" />
        </span>
      )}
      {wide && !docked && (
        <div className="flex h-5 shrink-0 items-center justify-center">
          <div role="presentation" aria-label={tc("dragToMove")} onPointerDown={(e) => begin("move", e)} onPointerMove={track} onPointerUp={finish} onPointerCancel={finish} className="grid h-5 w-12 cursor-grab touch-none place-items-center text-muted-foreground transition-colors hover:text-foreground active:cursor-grabbing">
            <GripHorizontal className="size-4" aria-hidden />
          </div>
        </div>
      )}
      <div ref={header} onPointerDown={(e) => begin("move", e)} onPointerMove={track} onPointerUp={finish} onPointerCancel={finish} className={cn("flex shrink-0 items-center gap-2 border-b border-border px-4", docked ? "h-[64px]" : wide ? "pt-0 pb-3" : "py-3", wide && "cursor-grab touch-none active:cursor-grabbing")}>
        {docking && <DockHint />}
        {agents.length > 1 && (!pinned || docked) ? (
          // With several CoTraders the name in the header is the way to change which one is talking (not in a pinned window: that one is its CoTrader's).
          <Popover open={switching} onOpenChange={setSwitching}>
            <PopoverTrigger asChild>
              <button type="button" aria-label={tc("talkingTo", { name: agent.name })} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                <AgentLogo logo={agent.logo} size={40} />
                <div className="min-w-0 flex-1">
                  <h2 className="flex items-center gap-1 text-sm font-bold">
                    <span className="truncate">{agent.name}</span>
                    <ChevronDown className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", switching && "rotate-180")} aria-hidden />
                  </h2>
                  {left !== null && <p className="truncate text-xs text-muted-foreground">{tc("msgsLeft", { count: left })}</p>}
                </div>
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-64 gap-0 rounded-none border border-border bg-card p-1 shadow-none ring-0">
              {agents.map((a) => (
                <button key={a.id} type="button" onClick={() => { onChoose(a.id); setSwitching(false); }} className={cn("flex h-12 w-full items-center gap-3 px-2 text-left text-sm transition-colors hover:bg-secondary", a.id === agent.id && "bg-secondary")}>
                  <AgentLogo logo={a.logo} size={32} />
                  <span className="min-w-0 flex-1 truncate font-bold">{a.name}</span>
                  {a.id === agent.id && <Check className="size-4 shrink-0 text-primary" aria-hidden />}
                </button>
              ))}
            </PopoverContent>
          </Popover>
        ) : (
          <>
            <AgentLogo logo={agent.logo} size={40} />
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-sm font-bold">{agent.name}</h2>
              {left !== null && <p className="truncate text-xs text-muted-foreground">{tc("msgsLeft", { count: left })}</p>}
            </div>
          </>
        )}
        {compact ? (
          actions.length > 0 && (
            <Popover open={menu} onOpenChange={setMenu}>
              <PopoverTrigger asChild>
                <button type="button" aria-label={cm("more")} title={cm("more")} className={iconButton}>
                  <MoreHorizontal className="size-4" aria-hidden />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="z-[120] w-60 gap-0 rounded-none border border-border bg-card p-1 shadow-none ring-0">
                {actions.map((a) => (
                  <button key={a.key} type="button" disabled={a.disabled} onClick={() => { setMenu(false); a.run(); }} className={cn("flex h-10 w-full items-center gap-3 px-2.5 text-left text-sm font-bold transition-colors hover:bg-secondary disabled:opacity-40", a.on && "text-primary")}>
                    <a.Icon className={cn("size-4 shrink-0", a.fill && "fill-current")} aria-hidden /> <span className="truncate">{a.label}</span>
                  </button>
                ))}
              </PopoverContent>
            </Popover>
          )
        ) : (
          actions.map((a) => (
            <Tip key={a.key} text={a.tip}>
              <button type="button" onClick={a.run} disabled={a.disabled} aria-pressed={a.on === undefined ? undefined : a.on} aria-label={a.label} className={cn(iconButton, a.on && "text-primary", a.disabled && "opacity-40")}>
                <a.Icon className={cn("size-4", a.fill && "fill-current")} aria-hidden />
              </button>
            </Tip>
          ))
        )}
        <Tip text={cm("close")}>
          <button type="button" onClick={onClose} aria-label={tc("closeChat")} className={cn(iconButton, "text-destructive hover:bg-destructive/10 hover:text-destructive")}>
            <X className="size-4" aria-hidden />
          </button>
        </Tip>
      </div>

      <ChatThread key={agent.id} agentId={agent.id} name={agent.name} logo={agent.logo} turns={turns} onTurns={onTurns} text={draft} onText={onText} left={left} onLeft={onLeft} onReply={onReply} onSetup={onSetup}  ask={ask} onAsked={onAsked} />

      <Modal open={clearing} onClose={() => setClearing(false)} title={tc("clearTitle")}>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {tc("clearText", { name: agent.name })}
        </p>
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button type="button" onClick={() => setClearing(false)} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">
            {tc("keepConversation")}
          </button>
          <button
            type="button"
            onClick={() => {
              setClearing(false);
              onClear();
            }}
            className="cut-btn cut-btn-danger inline-flex h-11 items-center px-6 text-sm font-bold"
          >
            {tc("clearConfirm")}
          </button>
        </div>
      </Modal>
      {wide && !docked && HANDLES.map((h) => <div key={h.edge} aria-hidden onPointerDown={(e) => begin(h.edge, e)} onPointerMove={track} onPointerUp={finish} onPointerCancel={finish} className={cn("absolute z-10 touch-none", h.className)} />)}
    </div>
  );
}

/**
 * The chat with the person's CoTraders: a button in the corner that opens a CoTrader's chat as a dialog over the dimmed page. On a wide screen the window can be dragged
 * and resized (between a smallest and a largest size), and pinned: a pinned chat stays on the screen over the page with no dimming, so the app can be used while it is open,
 * and up to five can be pinned (one for each CoTrader). On a phone the dialog is a sheet. Each CoTrader keeps its conversation and its unsent message while the app is open.
 * Everything it knows comes from the server, which lets it only read.
 */
/** The gap between the floating button and the edge of the screen, and the least height it may be dragged to (below the phone's top bar). */
const UNREAD_KEY = "replay:chat-unread";
const FAB_GAP = () => (typeof window !== "undefined" && window.innerWidth >= 768 ? 24 : 16);
const FAB_TOP = 64;

export function AgentChat() {
  const [open, setOpen] = useState(false);
  // The dialog dims and blurs the page; the page does not scroll behind it. (A pinned chat does neither.)
  useScrollLock(open);
  const [agents, setAgents] = useState<Mine[]>([]);
  /** A question waiting for its chat to open (see `AgentAsk`). */
  const [pendingAsk, setPendingAsk] = useState<AgentAsk | null>(null);
  const me = useMe();
  const [activeId, setActiveId] = useState<string | null>(null);
  // The chats pinned to the screen, in the order they were last used: the last is on top.
  const [pinned, setPinned] = useState<string[]>([]);
  const [scrolled, setScrolled] = useState(false);
  // On a phone the button is folded to its picture from the start: its words take room from a small screen. It stays folded there: a finger has no hover, and a tap would leave it opened.
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(max-width: 767px)");
    const read = () => setPhone(q.matches);
    const id = setTimeout(read, 0);
    q.addEventListener("change", read);
    return () => {
      clearTimeout(id);
      q.removeEventListener("change", read);
    };
  }, []);
  const folded = scrolled || phone;
  // The floating button can be dragged: it then goes to the nearer edge and stays there (kept in this browser).
  const [place, setPlace] = useState<FabPlace>(DEFAULT_PLACE);
  const [drag, setDrag] = useState<{ dx: number; dy: number; settling: boolean; snapped?: boolean; dropped?: boolean; landed?: boolean } | null>(null);
  const fabBox = useRef<HTMLDivElement>(null);
  const press = useRef<{ id: number; x: number; y: number; rect: DOMRect; moved: boolean } | null>(null);
  const justDragged = useRef(false);
  // While the button is being dragged, a cross waits at the bottom of the screen: let go on it and the button is hidden.
  const bin = useRef<HTMLDivElement>(null);
  const [overBin, setOverBin] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setPlace(readPlace(window.localStorage.getItem(FAB_KEY))), 0);
    return () => clearTimeout(id);
  }, []);
  // A smaller window keeps the button on the screen.
  useEffect(() => {
    const keep = () => {
      const h = fabBox.current?.offsetHeight ?? 56;
      setPlace((p) => (p.y === null ? p : { ...p, y: clampY(p.y, h, window.innerHeight, FAB_TOP, FAB_GAP()) }));
    };
    window.addEventListener("resize", keep);
    return () => window.removeEventListener("resize", keep);
  }, []);
  const router = useRouter();
  const pathname = usePathname();
  const tc = useTranslations("chat");
  const { settings, set } = useSettings();
  const pinByDefault = settings.pinByDefault;
  const [left, setLeft] = useState<number | null>(null);
  // Each CoTrader keeps its own conversation while the app is open.
  const [talks, setTalks] = useState<Record<string, Turn[]>>({});
  // The CoTraders whose saved conversation has been asked for.
  const restored = useRef<Set<string>>(new Set());
  // What is typed and not sent, for each CoTrader: it stays when the chat is closed and comes back with it.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  // The CoTrader whose chat is being closed with something typed in it (the question is waiting), if any.
  const [asking, setAsking] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const panels = useRef<Record<string, HTMLDivElement | null>>({});
  const label = useRef<HTMLSpanElement>(null);
  // Which chats are on the screen now, for deciding whether a new answer has to be announced.
  const visible = useRef<Set<string>>(new Set());
  // Messages that arrived in each chat while it was not on the screen, counted on the floating button. Kept in this browser so a reload does not lose them.
  const [unread, setUnread] = useState<Record<string, number>>({});
  const unreadRead = useRef(false);
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(UNREAD_KEY) ?? "{}") as Record<string, number>;
        setUnread((now) => ({ ...saved, ...now }));
      } catch {
        /* nothing remembered: nothing is unread */
      }
      unreadRead.current = true;
    }, 0);
    return () => clearTimeout(id);
  }, []);
  useEffect(() => {
    if (!unreadRead.current) return;
    try {
      localStorage.setItem(UNREAD_KEY, JSON.stringify(unread));
    } catch {
      /* the count is just not remembered */
    }
  }, [unread]);
  // Where the chat grew from: the button that was clicked, or the corner where it sits. (Not set when a pinned chat is unpinned: it is already there.)
  const origin = useRef<DOMRect | null>(null);
  const skipGrow = useRef(false);
  const growing = useRef<string | null>(null);
  const [wide, setWide] = useState(false);
  // Chats in the right sidebar (stacked with other widgets, lib/rightDock): only on a screen wide enough for it.
  const dock = useRightDock();
  const [canDock, setCanDock] = useState(false);
  /** Where a chat was when it was docked: its slice of the sidebar fills out from there. */
  const dockFrom = useRef<{ id: string; rect: DOMRect } | null>(null);
  const [rects, setRects] = useState<Record<string, Stored>>({});
  const rectsRef = useRef<Record<string, Stored>>({});
  // Set once the remembered pins are read, so the empty list the app starts with does not overwrite them.
  const pinsRead = useRef(false);
  const loaded = useRef(false);

  // The button carries its words at the top of a page and folds down to the picture once the page is scrolled. Only the
  // page's own scroll folds it; scrolling inside a dialog, dropdown or other nested scroll container is ignored.
  useEffect(() => {
    const onScroll = (e: Event) => {
      const t = e.target;
      if (t !== document && t !== document.documentElement && t !== document.body) return;
      const top = (document.scrollingElement ?? document.documentElement).scrollTop;
      setScrolled(top > 40);
    };
    window.addEventListener("scroll", onScroll, true);
    return () => window.removeEventListener("scroll", onScroll, true);
  }, []);

  // The chat opens with the default CoTrader until another is picked in the panel.
  const active = agents.find((a) => a.id === activeId) ?? agents.find((a) => a.isDefault) ?? agents[0] ?? null;
  // The floating button is always the default CoTrader's, whichever chat was used last.
  const fab = agents.find((a) => a.isDefault) ?? agents[0] ?? null;
  const name = fab?.name ?? "CoTrader";
  // Pinned chats of CoTraders that are still there (one that was deleted or put to sleep drops out).
  const livePinned = pinned.filter((id) => agents.some((a) => a.id === id));
  const isPinned = (id: string) => livePinned.includes(id);

  const dockable = wide && canDock;
  // On a CoTrader's own chat screen its conversation is the page: no window of it floats over it, and none sits in the side panel. Both are back on leaving.
  const here = pathname.startsWith("/chat/") ? pathname.split("/")[2] : null;
  useInDock(dockable ? agents.map((a) => a.id).filter((id) => id !== here) : []);
  const docks = dockable ? dock.shown.filter((id) => agents.some((a) => a.id === id)) : [];
  const docksKey = docks.join(",");
  const isDocked = (id: string) => docks.includes(id);
  /** Brings a pinned chat to the front. */
  const raise = useCallback((id: string) => setPinned((p) => (p[p.length - 1] === id ? p : [...p.filter((x) => x !== id), id])), []);

  /** Opens a CoTrader's chat: its pinned window comes to the front when it has one, else it opens as a dialog. */
  const openFor = useCallback(
    (id: string) => {
      // In the sidebar already: it is shown there, and the sidebar unfolded.
      if (rightDock.shown().includes(id)) {
        rightDock.expand(id);
        setActiveId(id);
        setOpen(false);
        return;
      }
      if (wide && pinned.includes(id)) {
        raise(id);
        setOpen(false);
        return;
      }
      // On a wide screen, when the person has asked for chats to open pinned, pin it straight away
      // (unless the screen is already full of pinned chats: then fall back to a dialog).
      if (wide && pinByDefault) {
        const liveCount = pinned.filter((pid) => agents.some((a) => a.id === pid)).length;
        if (liveCount < MAX_PINNED) {
          growing.current = id;
          setPinned((p) => [...p.filter((x) => x !== id), id]);
          setActiveId(id);
          setOpen(false);
          return;
        }
      }
      setActiveId(id);
      setOpen(true);
    },
    [wide, pinned, raise, pinByDefault, agents],
  );

  /** A pinned window with its header under `at`. With the screen full of them, the oldest makes room. */
  const floatAt = useCallback((id: string, at: { x: number; y: number }) => {
    const screen = { w: window.innerWidth, h: window.innerHeight };
    const was = rectsRef.current[id];
    const rect = fit({ ...(was ? adapt(was, screen) : defaultRect(0, screen)), x: at.x - 160, y: at.y - 20 }, screen);
    rectsRef.current = { ...rectsRef.current, [id]: { ...rect, vw: screen.w, vh: screen.h } };
    setRects(rectsRef.current);
    try {
      localStorage.setItem(RECTS_KEY, JSON.stringify(rectsRef.current));
    } catch {
      /* the place just is not remembered */
    }
    rightDock.remove(id);
    setPinned((p) => [...p.filter((x) => x !== id), id].slice(-MAX_PINNED));
    setActiveId(id);
    setOpen(false);
  }, []);

  // Asking to chat (an id says which CoTrader) opens a chat, or leads to the Agents screen when there is none to talk to yet.
  const show = useCallback(
    (e: Event) => {
      if (agents.length === 0) return router.push("/agents");
      const detail = (e as CustomEvent<{ id?: string; ask?: string; at?: { x: number; y: number } }>).detail;
      const id = detail?.id && agents.some((a) => a.id === detail.id) ? detail.id : (activeId ?? active?.id ?? agents[0].id);
      if (detail?.ask) setPendingAsk({ agentId: id, text: detail.ask, nonce: Date.now() });
      // Pulled out and let go somewhere: its window floats there, out of the sidebar if it was in it.
      if (detail?.at && wide) return floatAt(id, detail.at);
      openFor(id);
    },
    [agents, router, openFor, activeId, active, wide, floatAt],
  );
  useEffect(() => {
    window.addEventListener(AGENT_EVENT, show);
    return () => window.removeEventListener(AGENT_EVENT, show);
  }, [show]);

  // Wide screens can drag, resize and pin; a phone gets the sheet. The remembered places are read once the browser is there.
  useEffect(() => {
    const q = window.matchMedia("(min-width: 768px)");
    const sync = () => setWide(q.matches);
    const q2 = window.matchMedia("(min-width: 1024px)");
    const sync2 = () => setCanDock(q2.matches);
    const id = setTimeout(() => {
      sync();
      sync2();
      rectsRef.current = readRects();
      setRects(rectsRef.current);
      setPinned(readPinned());
      pinsRead.current = true;
    }, 0);
    q.addEventListener("change", sync);
    q2.addEventListener("change", sync2);
    // A smaller window of the browser pulls the chats back onto the screen (what is remembered is not changed until one is moved).
    const onResize = () => {
      setRects((r) => ({ ...r }));
    };
    window.addEventListener("resize", onResize);
    return () => {
      clearTimeout(id);
      q.removeEventListener("change", sync);
      q2.removeEventListener("change", sync2);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  // The person's CoTraders and how many messages are left: asked when the app opens, and again when the Agents screen changes something.
  useEffect(() => {
    const load = () =>
      fetch("/api/agent", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { agents?: Mine[]; left?: number; provider?: unknown } | null) => {
          if (j?.agents) {
            // A sleeping CoTrader does not answer, so it is not offered here at all.
            const awake = j.agents.filter((a) => !a.asleep);
            setAgents(awake);
            const first = awake.find((a) => a.isDefault) ?? awake[0];
            setDefaultAgent(first ? { id: first.id, name: first.name } : null);
            // What was said before is brought back, once for each CoTrader (never over what has been said since this page opened).
            for (const a of j.agents) {
              if (restored.current.has(a.id)) continue;
              restored.current.add(a.id);
              void fetch(`/api/agent/${a.id}/messages`, { cache: "no-store" })
                .then((r) => (r.ok ? r.json() : null))
                .then((m: { messages?: Turn[] } | null) => {
                  if (m?.messages?.length) setTalks((all) => ((all[a.id]?.length ?? 0) > 0 ? all : { ...all, [a.id]: m.messages! }));
                })
                .catch(() => {});
            }
            setActiveId(null); // back to the default: it may have just been changed
          }
          // On their own model account there is no daily count to show.
          setLeft(j?.provider ? null : typeof j?.left === "number" ? j.left : null);
        })
        .catch(() => {});
    if (!loaded.current) {
      loaded.current = true;
      void load();
    }
    window.addEventListener(AGENT_PROFILE_EVENT, load);
    return () => window.removeEventListener(AGENT_PROFILE_EVENT, load);
  }, []);

  // Autopilot writes into its CoTrader's chat by itself, so a chat that was opened reads again for what it added.
  const watching = open || docksKey !== "";
  useEffect(() => {
    if (!watching) return;
    const ids = agents.map((a) => a.id);
    const load = () => {
      if (document.visibilityState !== "visible") return;
      for (const id of ids) {
        void fetch(`/api/agent/${id}/messages`, { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .then((m: { messages?: Turn[] } | null) => {
            const reports = (m?.messages ?? []).filter((t) => t.role === "assistant" && t.looked?.length === 1 && t.looked[0] === "get_autopilot" && t.content.startsWith("Autopilot"));
            if (reports.length === 0) return;
            setTalks((all) => {
              const have = new Set((all[id] ?? []).map((t) => t.content + t.at));
              const added = reports.filter((t) => !have.has(t.content + t.at));
              // A chat not brought back yet gets all of it: adding only the reports would keep the rest from being restored.
              return added.length ? { ...all, [id]: all[id]?.length ? [...all[id], ...added] : m!.messages! } : all;
            });
          })
          .catch(() => {});
      }
    };
    load();
    const timer = window.setInterval(load, 30_000);
    return () => window.clearInterval(timer);
  }, [watching, agents]);

  // The windows on the screen: the pinned ones (on a wide screen) in their order, and the dialog if one is open and not pinned.
  const dialogId = open && active && !isDocked(active.id) ? active.id : null;
  const shown = [...(wide ? livePinned.filter((id) => !isDocked(id)) : []), ...(dialogId && !(wide && isPinned(dialogId)) ? [dialogId] : []), ...agents.map((a) => a.id).filter((id) => docks.includes(id))].filter((id) => id !== here);
  useEffect(() => {
    // A docked chat that is folded away is not on the screen.
    visible.current = new Set(shown.filter((id) => !(isDocked(id) && (dock.folded || !dockSlot(dock, id)?.open))));
    // What is on the screen has been read.
    if ([...visible.current].some((id) => unread[id])) setUnread((all) => Object.fromEntries(Object.entries(all).filter(([id]) => !visible.current.has(id))));
    setOpenChats([...shown].sort());
  });
  useEffect(() => () => setOpenChats(NO_CHATS), []);
  // The conversations are shared with the search, which finds a message in them.
  useEffect(() => {
    setChatLog(agents.filter((a) => (talks[a.id]?.length ?? 0) > 0).map((a) => ({ agentId: a.id, name: a.name, turns: talks[a.id] })));
  }, [agents, talks]);
  useEffect(() => () => setChatLog(NO_LOG), []);

  /** An answer that comes while its chat is not on the screen is announced, and tapping the message brings the chat back. */
  const announce = (a: Mine, reply: string, title = tc("replied", { name: a.name })) => {
    if (visible.current.has(a.id)) return;
    setUnread((all) => ({ ...all, [a.id]: (all[a.id] ?? 0) + 1 }));
    if (!settings.popups) return;
    pushToast({
      id: `reply:${a.id}:${clock()}`,
      title,
      body: reply,
      tone: "good",
      kind: "info",
      silent: true,
      onOpen: () => {
        origin.current = null;
        openFor(a.id);
      },
    });
  };

  // The default CoTrader starts the conversation about a new position on its own: a short question with Yes and No under it. Each alert is offered once.
  const offerNow = useRef<(d: { id: number; mint: string; label: string }) => void>(() => {});
  useEffect(() => {
    offerNow.current = (d) => {
      const def = agents.find((a) => a.isDefault) ?? agents[0];
      if (!def) return;
      let seen: number[] = [];
      try {
        seen = JSON.parse(localStorage.getItem(OFFERED_KEY) ?? "[]") as number[];
      } catch {
        /* nothing remembered: the offer is made */
      }
      if (seen.includes(d.id)) return;
      try {
        localStorage.setItem(OFFERED_KEY, JSON.stringify([...seen, d.id].slice(-200)));
      } catch {
        /* the same alert could be offered again after a reload */
      }
      const who = me?.account.displayName?.trim();
      const text = who ? tc("offerNamed", { who, label: d.label }) : tc("offer", { label: d.label });
      setTalks((all) => ({ ...all, [def.id]: [...(all[def.id] ?? NONE), { role: "assistant", content: text, at: clock(), offer: { mint: d.mint, label: d.label } }] }));
      announce(def, text, tc("hasQuestion", { name: def.name }));
    };
  });
  // A paper trade the CoTrader suggested has been made: it says so in the chat (the one that suggested it), and tells the person if the chat is not on the screen.
  // A perps order says what it was in `text` and `title`, already written.
  type Done = { agentId?: string; done?: PaperTradeDone; text?: string; title?: string; card?: PnlCardData | null };
  const tradeDone = useRef<(d: Done) => void>(() => {});
  useEffect(() => {
    tradeDone.current = ({ agentId: id, done, text: said, title, card }) => {
      const who = agents.find((a) => a.id === id) ?? agents.find((a) => a.isDefault) ?? agents[0];
      const text = said ?? (done ? tradeDoneMessage(done) : "");
      if (!who || !text) return;
      setTalks((all) => ({ ...all, [who.id]: [...(all[who.id] ?? NONE), { role: "assistant", content: text, at: clock(), ...(card ? { card } : {}) }] }));
      // Kept with the conversation, so it is still there after a reload (the P&L card is only shown now).
      void fetch(`/api/agent/${who.id}/messages`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ say: text }) }).catch(() => {});
      announce(who, text, title ?? (done?.side === "buy" ? tc("buyDone") : tc("sellDone")));
    };
  });
  // A review of a suggested trade has ended: its card shows how, here and after a reload.
  const proposalResult = useRef<(d: { agentId?: string; proposal?: unknown; result?: ProposalResult }) => void>(() => {});
  useEffect(() => {
    proposalResult.current = ({ agentId: id, proposal, result }) => {
      const who = agents.find((a) => a.id === id) ?? agents.find((a) => a.isDefault) ?? agents[0];
      if (!who || !proposal || (result !== "placed" && result !== "declined")) return;
      const key = proposalKey(proposal);
      setTalks((all) => {
        const turns = all[who.id] ?? NONE;
        // The newest answer holding this suggestion with no result yet, as the server does when it keeps the result.
        for (let i = turns.length - 1; i >= 0; i--) {
          const list = turns[i].proposals ?? [];
          const at = list.findIndex((p, n) => (turns[i].results?.[n] ?? null) === null && proposalKey(p) === key);
          if (at < 0) continue;
          const results = list.map((_, n) => turns[i].results?.[n] ?? null);
          results[at] = result;
          return { ...all, [who.id]: turns.map((x, n) => (n === i ? { ...x, results } : x)) };
        }
        return all;
      });
      void fetch(`/api/agent/${who.id}/messages`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ proposal, result }) }).catch(() => {});
    };
  });
  useEffect(() => {
    const on = (e: Event) => proposalResult.current((e as CustomEvent<{ agentId?: string; proposal?: unknown; result?: ProposalResult }>).detail ?? {});
    window.addEventListener(PROPOSAL_RESULT_EVENT, on);
    return () => window.removeEventListener(PROPOSAL_RESULT_EVENT, on);
  }, []);
  useEffect(() => {
    const on = (e: Event) => tradeDone.current((e as CustomEvent<Done>).detail);
    window.addEventListener(PAPER_TRADE_DONE_EVENT, on);
    return () => window.removeEventListener(PAPER_TRADE_DONE_EVENT, on);
  }, []);
  useEffect(() => {
    const on = (e: Event) => offerNow.current((e as CustomEvent<{ id: number; mint: string; label: string }>).detail);
    window.addEventListener(NEW_POSITION_EVENT, on);
    return () => window.removeEventListener(NEW_POSITION_EVENT, on);
  }, []);

  /**
   * Where the floating button sits, which every chat grows out of and shrinks back into, whatever opened it. The button is not on the screen while a chat is open
   * (or when it is hidden), so its place is then worked out from where the person last left it.
   */
  const cornerRect = () => {
    const box = fabBox.current?.getBoundingClientRect();
    if (box) return new DOMRect(place.side === "left" ? box.left : box.right - 56, box.bottom - 56, 56, 56);
    const gap = FAB_GAP();
    const top = place.y === null ? window.innerHeight - gap - 56 : clampY(place.y, 56, window.innerHeight, FAB_TOP, gap);
    return new DOMRect(place.side === "left" ? gap : window.innerWidth - gap - 56, top, 56, 56);
  };
  const flip = (to: DOMRect, from: DOMRect) => `translate(${from.left + from.width / 2 - (to.left + to.width / 2)}px, ${from.top + from.height / 2 - (to.top + to.height / 2)}px) scale(${from.width / to.width}, ${from.height / to.height})`;

  /** Grows a chat that has just appeared out of `from`. */
  const grow = (el: HTMLElement, from: DOMRect) => el.animate([{ transform: flip(el.getBoundingClientRect(), from), opacity: 0.2 }, { transform: "none", opacity: 1 }], { duration: 340, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });

  // Opening: the dialog starts as the button and grows into place. (`origin` is set only when a docked chat is undocked: it then comes out of the sidebar.)
  useLayoutEffect(() => {
    const el = dialogId ? panels.current[dialogId] : null;
    if (!open || !el || motionReduced()) return;
    if (skipGrow.current) {
      skipGrow.current = false;
      return;
    }
    grow(el, origin.current ?? cornerRect());
    origin.current = null;
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps -- it runs when the dialog opens, not each time the rest changes

  // A chat that is pinned or brought up is the one in front.
  useEffect(() => rightDock.setWidgetFront(false), [pinned]);

  // A chat that opens straight into a pinned window grows out of the button too.
  useLayoutEffect(() => {
    const el = growing.current ? panels.current[growing.current] : null;
    if (!el) return;
    growing.current = null;
    if (!motionReduced()) grow(el, cornerRect());
  }, [pinned]); // eslint-disable-line react-hooks/exhaustive-deps -- it runs when a chat is pinned by opening it

  // Docking: a chat fills out from where it was into its slice of the sidebar, revealed rather than stretched.
  useLayoutEffect(() => {
    const from = dockFrom.current;
    const el = from && isDocked(from.id) ? panels.current[from.id] : null;
    if (!el || !from) return;
    dockFrom.current = null;
    if (motionReduced()) return;
    const to = el.getBoundingClientRect();
    const start = `inset(${from.rect.top - to.top}px ${to.right - from.rect.right}px ${to.bottom - from.rect.bottom}px ${from.rect.left - to.left}px)`;
    el.animate([{ clipPath: start, opacity: 0.4 }, { clipPath: "inset(0px 0px 0px 0px)", opacity: 1 }], { duration: 360, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
  }, [docksKey]); // eslint-disable-line react-hooks/exhaustive-deps -- it runs when the stack changes, not each time the rest does

  /** Puts a chat in the right sidebar, or takes it out: into a dialog that grows out of the sidebar, or a pinned window where it was let go. */
  function toggleDock(id: string, at?: { x: number; y: number }) {
    const el = panels.current[id];
    if (isDocked(id)) {
      if (at) return floatAt(id, at);
      rightDock.remove(id);
      setActiveId(id);
      origin.current = el ? el.getBoundingClientRect() : null;
      skipGrow.current = false;
      setOpen(true);
      return;
    }
    dockFrom.current = el ? { id, rect: el.getBoundingClientRect() } : null;
    if (!rightDock.add(id)) {
      dockFrom.current = null;
      pushToast({ id: `dock-full:${clock()}`, title: tc("dockFull"), body: tc("dockFullBody", { max: DOCK_MAX_ITEMS }), tone: "bad", kind: "info", silent: true });
      return;
    }
    setPinned((p) => p.filter((x) => x !== id));
    setActiveId(id);
    setOpen(false);
  }

  /** Closes a chat: a pinned one goes at once; the dialog shrinks back into the button first. */
  function closeChat(id: string) {
    setAsking(null);
    if (isDocked(id)) {
      const el = panels.current[id];
      if (!el || motionReduced()) return rightDock.remove(id);
      el.animate([{ transform: "none" }, { transform: "translateX(100%)" }], { duration: 240, easing: "ease-in", fill: "forwards" }).finished.then(
        () => rightDock.remove(id),
        () => rightDock.remove(id),
      );
      return;
    }
    if (isPinned(id)) {
      setPinned((p) => p.filter((x) => x !== id));
      if (dialogId === id) setOpen(false);
      return;
    }
    const el = panels.current[id];
    if (!el || motionReduced()) return setOpen(false);
    setClosing(true);
    el.animate([{ transform: "none", opacity: 1 }, { transform: flip(el.getBoundingClientRect(), cornerRect()), opacity: 0 }], { duration: 220, easing: "ease-in", fill: "forwards" }).finished.then(
      () => {
        setClosing(false);
        setOpen(false);
      },
      () => setOpen(false),
    );
  }

  /** Closing with something typed and not sent asks first. What was typed stays in the box either way. */
  function requestClose(id: string) {
    if ((drafts[id] ?? "").trim()) setAsking(id);
    else closeChat(id);
  }

  /** Pins the open dialog to the screen (it stays where it is, and the page is let go), or unpins a pinned chat (it becomes the dialog again). */
  function togglePin(id: string) {
    if (isPinned(id)) {
      skipGrow.current = true;
      setPinned((p) => p.filter((x) => x !== id));
      setActiveId(id);
      setOpen(true);
      return;
    }
    if (livePinned.length >= MAX_PINNED) return;
    setPinned((p) => [...p.filter((x) => x !== id), id]);
    setOpen(false);
  }

  // Escape closes the dialog like the X does (a pinned chat is not a dialog: it stays), and a typed message is not lost to a reload by accident.
  useEffect(() => {
    if (!open || !dialogId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && asking === null) requestClose(dialogId);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const anyDraft = Object.values(drafts).some((d) => d.trim());
  useEffect(() => {
    if (!anyDraft) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [anyDraft]);

  // The pinned chats are kept as they change.
  useEffect(() => {
    if (!pinsRead.current) return;
    try {
      localStorage.setItem(PINNED_KEY, JSON.stringify(pinned));
    } catch {
      /* the pins just are not remembered */
    }
  }, [pinned]);

  /** A window dragged or resized: its new place is shown at once, and kept (in this browser) when the gesture is over. */
  const setRect = (id: string, rect: Rect, commit: boolean) => {
    rectsRef.current = { ...rectsRef.current, [id]: { ...rect, vw: window.innerWidth, vh: window.innerHeight } };
    setRects(rectsRef.current);
    if (!commit) return;
    try {
      localStorage.setItem(RECTS_KEY, JSON.stringify(rectsRef.current));
    } catch {
      /* the place just is not remembered */
    }
  };

  // On a token's page the button asks about that token: its text says so, and pressing it sends the question.
  const tokenMint = /^\/(?:paper\/)?token\/([1-9A-HJ-NP-Za-km-z]{32,44})/.exec(pathname)?.[1] ?? null;
  const waiting = agents.reduce((n, a) => n + (unread[a.id] ?? 0), 0);
  // With something unread, the button opens the chat it is in.
  const fabTarget = unread[fab?.id ?? ""] ? fab?.id : (agents.find((a) => unread[a.id])?.id ?? fab?.id);
  const fabText = tokenMint ? tc("askName", { name }) : tc("chatWith", { name });

  // The button's width is whole pixels (the words are measured and rounded up, and every margin is in pixels), so the picture's edges fall on pixel rows and columns and its
  // 1px border is drawn at full strength. A fraction of a pixel anywhere puts it between two columns of pixels, and it looks dull.
  useLayoutEffect(() => {
    const el = label.current;
    if (!el) return;
    el.style.width = "";
    el.style.width = `${Math.ceil(el.scrollWidth)}px`;
  }, [name, open, fab, fabText]);

  // Nothing floats over the page until the person has created a CoTrader.
  if (!active || !fab) return null;
  // On a CoTrader's own chat screen the button would only point at itself.
  // Nor when the default CoTrader's chat is already on the screen, pinned. (Other chats on the screen do not hide it: it opens the default one.)
  // On the Account screen the button steps aside: it slides down and fades out (and back in when they leave), rather than vanishing.
  const away = pathname === "/account";
  const hideButton = () => {
    set({ chatButton: false });
    pushToast({ id: `chat-button-hidden:${clock()}`, title: tc("hiddenTitle"), body: tc("hiddenBody"), tone: "good", kind: "info", href: "/settings", silent: true });
  };
  /** Whether the pointer is on the cross, with room for a thumb around it. */
  const onBin = (x: number, y: number) => {
    const r = bin.current?.getBoundingClientRect();
    return !!r && Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2)) < r.width / 2 + 24;
  };
  // Dragging the floating button: it follows the pointer, and on letting go slides to the nearer edge at the height it was let go.
  const onFabDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || drag) return;
    setOverBin(false);
    press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, rect: (fabBox.current ?? e.currentTarget).getBoundingClientRect(), moved: false };
  };
  const onFabMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (!p.moved) {
      if (Math.hypot(dx, dy) < DRAG_SLOP) return;
      p.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const over = onBin(e.clientX, e.clientY);
    const at = over ? bin.current?.getBoundingClientRect() : undefined;
    if (over && !overBin) navigator.vibrate?.(15);
    setOverBin(over);
    // Over the cross the button jumps to its middle, so it is plain that letting go drops it there.
    setDrag(at ? { dx: at.left + at.width / 2 - (p.rect.left + p.rect.width / 2), dy: at.top + at.height / 2 - (p.rect.top + p.rect.height / 2), settling: false, snapped: true } : { dx, dy, settling: false });
  };
  const onFabUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const p = press.current;
    press.current = null;
    if (!p || p.id !== e.pointerId || !p.moved) return;
    justDragged.current = true;
    setTimeout(() => (justDragged.current = false), 0);
    const { rect } = p;
    // Let go on the cross: it shrinks away into it and is then hidden. Its old place is kept for when it is turned on again.
    if (onBin(e.clientX, e.clientY)) {
      setDrag((d) => d && { ...d, settling: true, dropped: true });
      setTimeout(() => {
        setDrag(null);
        hideButton();
      }, 220);
      return;
    }
    setOverBin(false);
    const side = nearestSide(rect.left + (e.clientX - p.x) + rect.width / 2, window.innerWidth);
    const gap = FAB_GAP();
    const top = clampY(rect.top + (e.clientY - p.y), rect.height, window.innerHeight, FAB_TOP, gap);
    const toLeft = side === "left" ? gap : window.innerWidth - gap - rect.width;
    setDrag({ dx: toLeft - rect.left, dy: top - rect.top, settling: true });
    // Once it has slid into place the place is kept, and the movement is let go of at the same moment, so nothing jumps.
    setTimeout(() => {
      const next: FabPlace = { side, y: top };
      setPlace(next);
      // The place and the end of the movement swap in the same frame, with no transition on the movement: letting it go while the base class still eased it made the button
      // jump out and glide back. It is cleared two frames later, once the new place has been painted.
      setDrag({ dx: 0, dy: 0, settling: false, landed: true });
      requestAnimationFrame(() => requestAnimationFrame(() => setDrag(null)));
      try {
        window.localStorage.setItem(FAB_KEY, JSON.stringify(next));
      } catch {
        // Not kept: the button is back where it started on the next visit.
      }
    }, 220);
  };

  const showButton = !open && settings.chatButton && !pathname.startsWith("/chat/") && pathname !== "/home" && !(wide && isPinned(fab.id)) && !isDocked(fab.id);
  // The cross is up while the button is being dragged, and while it shrinks into it.
  const binUp = showButton && !!drag && !drag.landed && (!drag.settling || !!drag.dropped);

  const windowFor = (id: string, order: number) => {
    const agent = agents.find((a) => a.id === id);
    if (!agent) return null;
    const docked = isDocked(id);
    const slot = docked ? dockSlot(dock, id) : null;
    const pinnedNow = wide && isPinned(id) && !docked;
    return (
      <ChatWindow
        key={id}
        agent={agent}
        agents={agents}
        modal={!pinnedNow && !docked}
        wide={wide}
        rect={wide ? (rects[id] ? adapt(rects[id], viewport()) : defaultRect(order, viewport())) : { x: 0, y: 0, w: 0, h: 0 }}
        z={docked ? 58 : pinnedNow ? 60 + livePinned.indexOf(id) : 81}
        pinned={pinnedNow}
        docked={docked}
        collapsed={docked && dock.folded}
        slot={slot}
        dockWidth={dock.width}
        canDock={wide && canDock}
        onDock={(at) => toggleDock(id, at)}
        fade={pinnedNow && settings.fadePinned}
        fadeLevel={settings.fadeOpacity / 100}
        canPin={livePinned.length < MAX_PINNED}
        turns={talks[id] ?? NONE}
        draft={drafts[id] ?? ""}
        left={left}
        attachPanel={(el) => {
          panels.current[id] = el;
        }}
        onRect={(r, commit) => setRect(id, r, commit)}
        onRaise={() => {
          if (!pinnedNow) return;
          rightDock.setWidgetFront(false);
          raise(id);
        }}
        onPin={() => togglePin(id)}
        onClose={() => requestClose(id)}
        onChoose={(next) => (docked ? (rightDock.replace(id, next), setActiveId(next)) : wide && isPinned(next) ? (raise(next), setOpen(false)) : setActiveId(next))}
        onTurns={(t) => setTalks((all) => ({ ...all, [id]: t }))}
        onText={(t) => setDrafts((all) => ({ ...all, [id]: t }))}
        onLeft={setLeft}
        onReply={(r) => announce(agent, r)}
        ask={pendingAsk?.agentId === id ? pendingAsk : null}
        onAsked={() => setPendingAsk(null)}
        onSetup={() => {
          closeChat(id);
          // Already on the Agents screen: just ask the card. Anywhere else: go there, and it opens on arrival.
          if (pathname === "/agents") window.dispatchEvent(new Event(CONNECTION_EVENT));
          else router.push("/agents?setup=chat");
        }}
        onClear={() => {
          setTalks((all) => ({ ...all, [id]: [] }));
          // The saved conversation goes too, or it would come back on the next reload.
          void fetch(`/api/agent/${id}/messages`, { method: "DELETE" }).catch(() => {});
        }}
        onExpand={() => {
          // The page opens first, in a new tab; only once it has, the chat here goes. If the browser refuses, the chat stays and says why.
          const opened = window.open(`/chat/${id}`, `stryke-chat-${id}`);
          if (!opened) {
            pushToast({ id: `chat-window-blocked:${clock()}`, title: tc("blockedTitle"), body: tc("blockedBody"), tone: "bad", kind: "info", silent: true });
            return;
          }
          setTimeout(() => closeChat(id), 400);
        }}
      />
    );
  };

  return (
    <>
      {/* Always there, and faded in while the button is dragged. Each layer fades by itself: a faded parent would switch the blur off until the fade was over. */}
      <div aria-hidden className="pointer-events-none fixed inset-x-0 bottom-0 z-30 h-56">
          <div className={cn("absolute inset-x-0 bottom-0 transition-opacity duration-300 motion-reduce:transition-none [mask-image:linear-gradient(to_top,black_40%,transparent)]", "h-full backdrop-blur-[2px]", binUp ? "opacity-100" : "opacity-0")} />
          <div className={cn("absolute inset-x-0 bottom-0 transition-opacity duration-300 motion-reduce:transition-none [mask-image:linear-gradient(to_top,black_40%,transparent)]", "h-2/3 backdrop-blur-[6px]", binUp ? "opacity-100" : "opacity-0")} />
          <div className={cn("absolute inset-x-0 bottom-0 transition-opacity duration-300 motion-reduce:transition-none [mask-image:linear-gradient(to_top,black_50%,transparent)]", "h-2/5 backdrop-blur-[14px]", binUp ? "opacity-100" : "opacity-0")} />
          <div className={cn("absolute inset-0 bg-gradient-to-t from-background via-background/70 to-transparent transition-opacity duration-300 motion-reduce:transition-none", binUp ? "opacity-100" : "opacity-0")} />
      </div>
      <div ref={bin} aria-hidden className={cn("pointer-events-none fixed bottom-[max(1.5rem,env(safe-area-inset-bottom))] left-1/2 z-30 grid size-14 -translate-x-1/2 place-items-center border transition-[opacity,translate,scale,color,background-color,border-color] duration-300 ease-out motion-reduce:transition-none", binUp ? "opacity-100" : "translate-y-8 scale-75 opacity-0", overBin ? "border-destructive text-destructive" : "border-border text-foreground", "bg-card")}>
        <X className="size-6" />
      </div>
      {showButton && (
        // The cut-corner button sets its own position, so the fixed place is the wrapper's.
        <div
          ref={fabBox}
          inert={away}
          aria-hidden={away || undefined}
          style={{ ...(place.y !== null ? { top: place.y, bottom: "auto" } : {}), ...(drag ? { translate: `${drag.dx}px ${drag.dy}px`, transition: drag.landed ? "none" : drag.settling ? "translate 200ms cubic-bezier(0.16, 1, 0.3, 1), scale 200ms ease-in, opacity 200ms ease-in" : drag.snapped ? "translate 150ms ease-out, scale 150ms ease-out" : "scale 150ms ease-out" } : {}) }}
          className={cn(
            "group/chat animate-in fade-in zoom-in-90 fixed bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 transition-[opacity,translate,scale] duration-300 ease-out motion-reduce:transition-none md:bottom-6",
            place.side === "left" ? "left-4 md:left-6" : "right-4 md:right-6",
            away && "pointer-events-none translate-y-4 scale-95 opacity-0",
            drag && overBin && "scale-125",
            drag?.dropped && "scale-0 opacity-0",
          )}
        >
          {/* Shows on hover or focus, at the top right: hides the button, and the toast says where it comes back. */}
          <button
            type="button"
            aria-label={tc("hideButton")}
            title={tc("hideButton")}
            onClick={hideButton}
            className="absolute -right-2 -top-2 z-10 grid size-6 place-items-center [&[hidden]]:hidden border border-border bg-card text-muted-foreground opacity-0 transition-[opacity,color,background-color,border-color] hover:border-destructive hover:bg-destructive hover:text-white focus-visible:opacity-100 group-hover/chat:opacity-100"
            hidden={phone || !!drag}
          >
            <X className="size-3.5" aria-hidden />
          </button>
          <button type="button" onPointerDown={onFabDown} onPointerMove={onFabMove} onPointerUp={onFabUp} onPointerCancel={() => { press.current = null; setDrag(null); setOverBin(false); }} onClick={(e) => { if (justDragged.current) return; if (tokenMint) setPendingAsk({ agentId: fab.id, text: analysisAsk(shortMint(tokenMint), tokenMint), nonce: Date.now() }); openFor(tokenMint ? fab.id : (fabTarget ?? fab.id)); }} aria-label={waiting ? `${fabText}. ${tc("unread", { count: waiting })}` : fabText} className={cn("cut-btn group flex touch-none items-center transition-[padding] duration-300 motion-reduce:transition-none", folded ? cn("p-0", !phone && "hover:p-[4px] focus-visible:p-[4px]") : "p-[4px]", drag && overBin && "[--edge:var(--destructive)]!")}>
            {/* The margin is 4px, not 0.25rem (3.5px here): the picture is 46px, so a half-pixel margin put its top and bottom edges between two rows of pixels and its 1px border was drawn at half strength, which looked dull. */}
            {/* Smoke and chevrons drift across the button while it is open and not pointed at. It sits above the button's own fill and under the picture and the words, and is
                clipped to the button's cut corners. */}
            <span aria-hidden className={cn("fab-fx pointer-events-none absolute inset-0 z-0 transition-opacity duration-300 [clip-path:polygon(var(--cut-in)_0,100%_0,100%_calc(100%-var(--cut-in)),calc(100%-var(--cut-in))_100%,0_100%,0_var(--cut-in))]", folded ? "opacity-0" : "opacity-100 group-hover:opacity-0 group-focus-visible:opacity-0")} />
            {/* The picture sits in a 1px frame in the border colour, cut at its top-left corner (and its bottom-right while the button is folded to just the picture). The frame
                and the picture are cut on parallel diagonals, the picture's a little inside the frame's, so the frame shows as a border along the diagonal as well as the straight
                sides, where a border on the image itself would stop at the cut. While the button is open, the picture's cut is 8.66px, not the button's 11px: the picture's corner is 4px in from the button's on both axes, which
                would leave the two slants 4 x 1.41 = 5.66px apart; trimming the cut brings them to 4px, the same as the top, left and bottom. It fills the button inside its 1px edge while the button is folded, and shrinks to leave a 4px margin
                when it opens. */}
            <span className={cn("relative block shrink-0 bg-border p-px transition-[clip-path,width,height] duration-300 [clip-path:polygon(var(--tl)_0,100%_0,100%_calc(100%_-_var(--br)),calc(100%_-_var(--br))_100%,0_100%,0_var(--tl))] motion-reduce:transition-none", folded ? cn("size-[54px] [--br:11px] [--bri:10.4px] [--tl:11px] [--tli:10.4px]", !phone && "group-hover:size-[46px] group-hover:[--br:0px] group-hover:[--bri:0px] group-hover:[--tl:8.66px] group-hover:[--tli:8.07px] group-focus-visible:size-[46px] group-focus-visible:[--br:0px] group-focus-visible:[--bri:0px] group-focus-visible:[--tl:8.66px] group-focus-visible:[--tli:8.07px]") : "size-[46px] [--br:0px] [--bri:0px] [--tl:8.66px] [--tli:8.07px]")}>
              <span className="block size-full [clip-path:polygon(var(--tli)_0,100%_0,100%_calc(100%_-_var(--bri)),calc(100%_-_var(--bri))_100%,0_100%,0_var(--tli))]">
                <AgentLogo logo={fab.logo} size={52} fill always className="border-0" />
              </span>
            </span>
            <span ref={label} className={cn("relative overflow-hidden whitespace-nowrap text-sm font-bold transition-[max-width,margin,opacity] duration-300 motion-reduce:transition-none", folded ? cn("ml-0 max-w-0 opacity-0", !phone && "group-hover:ml-[12px] group-hover:mr-[18px] group-hover:max-w-[19rem] group-hover:opacity-100 group-focus-visible:ml-[12px] group-focus-visible:mr-[18px] group-focus-visible:max-w-[19rem] group-focus-visible:opacity-100") : "ml-[12px] mr-[18px] max-w-[19rem] opacity-100")}>{fabText}</span>
          </button>
          {/* On the cross: the button turns red with a cross of its own, and rings. */}
          <span aria-hidden className={cn("pointer-events-none absolute inset-0 z-20 grid place-items-center bg-destructive/80 text-white transition-opacity duration-200 [clip-path:polygon(11px_0,100%_0,100%_calc(100%-11px),calc(100%-11px)_100%,0_100%,0_11px)]", drag && overBin ? "opacity-100" : "opacity-0")}>
            <X className="size-6" />
          </span>
          {drag && overBin && !drag.dropped && <span aria-hidden className="pointer-events-none absolute inset-0 animate-ping bg-destructive motion-reduce:hidden [clip-path:polygon(evenodd,11px_0,100%_0,100%_calc(100%-11px),calc(100%-11px)_100%,0_100%,0_11px,11px_0,11.8px_2px,2px_11.8px,2px_calc(100%-2px),calc(100%-11.8px)_calc(100%-2px),calc(100%-2px)_calc(100%-11.8px),calc(100%-2px)_2px,11.8px_2px)]" />}
          {waiting > 0 && (
            <span aria-hidden className="pointer-events-none absolute -left-2 -top-2 z-10 grid h-6 min-w-6 place-items-center border border-primary bg-primary px-1 text-xs font-bold leading-none tabular-nums text-primary-foreground">
              {badgeText(waiting)}
            </span>
          )}
        </div>
      )}

      {/* Behind the dialog the page is dimmed and blurred like behind any dialog; a click on it asks to close. A pinned chat has no backdrop. */}
      {dialogId && !(wide && isPinned(dialogId)) && <div aria-hidden onClick={() => requestClose(dialogId)} className={cn("fixed inset-0 z-[80] touch-none bg-background/80 backdrop-blur-sm transition-opacity duration-200 animate-in fade-in-0", closing && "opacity-0")} />}

      {shown.map((id, order) => windowFor(id, order))}

      {/* Folded away: a small tab at the right edge brings the sidebar back. */}
      {dock.shown.length > 0 && <DockPanel />}
      {dock.folded && dock.shown.length > 0 && <DockTab />}

      <Modal open={asking !== null} onClose={() => setAsking(null)} title={tc("closeTitle")}>
        <p className="text-sm leading-relaxed text-muted-foreground">{tc("closeText")}</p>
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button type="button" onClick={() => setAsking(null)} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">
            {tc("keepTyping")}
          </button>
          <button type="button" onClick={() => asking !== null && closeChat(asking)} className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold">
            {tc("closeChat")}
          </button>
        </div>
      </Modal>
    </>
  );
}
