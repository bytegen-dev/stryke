"use client";

import Image from "next/image";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ArrowDown, Check, ChevronDown, Copy, Eraser, GripHorizontal, SquareArrowOutUpRight, Pin, Reply, X } from "lucide-react";
import { useSettings } from "@/components/SettingsProvider";
import { useScrollLock } from "@/components/useScrollLock";
import { pushToast } from "@/lib/toasts.ts";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { AgentLogo } from "@/components/AgentLogo";
import { TypedAnswer } from "@/components/TypedAnswer";
import { parseMarkdown, plainDocument, plainText } from "@/lib/agent/markdown.ts";
import { Modal } from "@/components/kit/Modal";
import { MarkLoader } from "@/components/MarkLoader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { adapt, defaultRect, fit, MAX_PINNED, parsePinned, parseRects, resize, type Edge, type Rect, type Stored, type Viewport } from "@/lib/agent/windows.ts";
import { motionReduced } from "@/lib/settings.ts";
import { cn } from "@/lib/utils";
import type { AgentAction } from "@/lib/agent/tools.ts";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { useWatchData } from "@/components/useWatchData";
import { useWallets } from "@/components/useWallets";
import { executeAgentAction } from "@/lib/wallet/execute.ts";

/** The event that opens the chat from anywhere (the Agent screen, search). */
export const AGENT_EVENT = "replay:agent";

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
  failed?: boolean;
  /** When the answer arrived (ms), so it can be typed in from the right place. */
  at?: number;
  /** A failed answer that connecting an account fixes: the link under it says which. */
  setup?: "connect" | "reconnect" | "model";
  /** The earlier message this one replies to (a short quote of it), so the CoTrader knows which one the person means. */
  replyTo?: Quote;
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
const NONE: Turn[] = [];

/** A CoTrader as the chat needs it. */
interface Mine {
  id: string;
  name: string;
  logo: string;
  isDefault: boolean;
  asleep?: boolean;
}
const LOOKED: Record<string, string> = { list_wallets: "wallets", get_positions: "positions", get_trades: "trades", get_alerts: "alerts" };
const ASKS = ["How are my wallets doing?", "What is my biggest position?", "Which alert came last, and why?"];

/**
 * The conversation itself: the answers so far, what it is doing, and the box to ask in. The panel and the window of its own both use it, so they read and behave the
 * same. The turns live with whoever holds this, so the panel can keep one conversation for each CoTrader.
 */
export function ChatThread({ agentId, name, turns, onTurns, text, onText, left, onLeft, onReply, onSetup }: { agentId: string; name: string; turns: Turn[]; onTurns: (turns: Turn[]) => void; /** What is typed in the box and not sent yet, held by the caller so it survives closing the chat. */ text: string; onText: (text: string) => void; left: number | null; onLeft: (left: number) => void; /** Told when an answer has arrived, so the caller can say so if the chat is no longer on screen. */ onReply?: (reply: string) => void; /** Takes the person to where an account is connected, from the link under an answer that failed for want of one. */ onSetup?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [replyTo, setReplyTo] = useState<Quote | null>(null);
  const [away, setAway] = useState(false);
  // Actions the CoTrader proposed this turn, waiting for the person to confirm or reject them in a box.
  const [pending, setPending] = useState<AgentAction[]>([]);
  const [acting, setActing] = useState(false);
  const [actError, setActError] = useState<string | null>(null);
  const { data, reload } = useWatchData(true);
  const watches = data?.watches ?? [];
  const { signer, connect: connectSigner, disconnect: disconnectSigner } = useSigningWallet();
  const { wallets } = useWallets();
  // The message just copied (its place in the conversation), for the check mark that says so.
  const [copied, setCopied] = useState<number | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  // Whether the conversation is at its end: new words keep it in view then, and leave the person alone when they have scrolled up to read.
  const atEnd = useRef(true);

  const toEnd = (smooth = false) => {
    atEnd.current = true;
    setAway(false);
    end.current?.scrollIntoView({ block: "end", behavior: smooth ? "smooth" : "auto" });
  };
  const follow = () => {
    if (atEnd.current) end.current?.scrollIntoView({ block: "end" });
  };

  useEffect(() => {
    if (atEnd.current) end.current?.scrollIntoView({ block: "end" });
  }, [turns, busy]);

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

  async function send(message: string) {
    const content = message.trim();
    if (!content || busy) return;
    const quote = replyTo ?? undefined;
    const next: Turn[] = [...turns, { role: "user", content, ...(quote ? { replyTo: quote } : {}) }];
    atEnd.current = true;
    onTurns(next);
    onText("");
    setReplyTo(null);
    setBusy(true);
    try {
      const res = await fetch("/api/agent/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ agentId, messages: next.filter((t) => !t.failed).map(({ role, content: c, replyTo: q }) => (q ? { role, content: c, replyTo: q } : { role, content: c })) }) });
      const j = (await res.json().catch(() => ({}))) as { reply?: string; looked?: string[]; actions?: AgentAction[]; left?: number; error?: string; setup?: string };
      if (typeof j.left === "number") onLeft(j.left);
      if (res.ok && j.reply) {
        onTurns([...next, { role: "assistant", content: j.reply, looked: j.looked, at: clock() }]);
        onReply?.(j.reply);
        if (j.actions && j.actions.length > 0) setPending(j.actions);
      }
      else onTurns([...next, { role: "assistant", content: j.error ?? "Your CoTrader can't be reached right now. Try again in a moment.", failed: true, setup: j.setup === "connect" || j.setup === "reconnect" || j.setup === "model" ? j.setup : undefined }]);
    } catch {
      onTurns([...next, { role: "assistant", content: "Your CoTrader can't be reached right now. Try again in a moment.", failed: true }]);
    } finally {
      setBusy(false);
    }
  }

  const needsWallet = pending.some((a) => a.kind === "transfer" || a.kind === "trade");
  const requiredWallets = [...new Set(pending.flatMap((action) => {
    if (action.kind !== "transfer" && action.kind !== "trade") return [];
    const wallet = watches.find((item) => item.id === action.watchId)?.wallet;
    return wallet ? [wallet] : [];
  }))];
  const readOnlySources = [...new Set(pending.flatMap((action) => {
    if (action.kind !== "transfer" && action.kind !== "trade") return [];
    const source = watches.find((item) => item.id === action.watchId);
    return !source || !source.imported ? [source?.wallet ?? action.watchId] : [];
  }))];
  const multipleSources = requiredWallets.length > 1;
  const signerMatches = Boolean(signer && !multipleSources && (!requiredWallets.length || requiredWallets[0] === signer.address));

  async function confirm() {
    if (!pending.length) return;
    if (readOnlySources.length) {
      setActError(`Import ${readOnlySources.map((wallet) => `${wallet.slice(0, 8)}…${wallet.slice(-4)}`).join(", ")} from the wallet menu before transferring or trading.`);
      return;
    }
    if (needsWallet && !signerMatches) {
      setActError(multipleSources ? "These actions use different source wallets. Ask the CoTrader to handle one source wallet at a time." : "Connect the source wallet before confirming.");
      return;
    }
    setActError(null);
    setActing(true);
    try {
      for (const action of pending) {
        await executeAgentAction(action, signer, watches);
      }
      setPending([]);
      void reload();
    } catch (e) {
      setActError(e instanceof Error ? e.message : "That could not be done.");
    } finally {
      setActing(false);
    }
  }

  function reject() {
    setPending([]);
    setActError(null);
  }

  return (
    <>
      <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        onScroll={(e) => {
          const el = e.currentTarget;
          const gap = el.scrollHeight - el.scrollTop - el.clientHeight;
          atEnd.current = gap < AT_END;
          setAway(gap > SHOW_LATEST);
        }}
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 py-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {turns.length === 0 ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm leading-relaxed text-muted-foreground">Ask about your wallets, positions, trades or alerts. {name} looks at what the app has read and answers in plain words.</p>
            <div className="flex flex-col items-start gap-2">
              {ASKS.map((a) => (
                <button key={a} type="button" onClick={() => void send(a)} className="border border-border bg-secondary px-3 py-2 text-left text-sm transition-colors hover:border-primary/50">
                  {a}
                </button>
              ))}
            </div>
          </div>
        ) : (
          turns.map((t, i) => (
            <div key={i} className={cn("group/msg flex max-w-[88%] flex-col gap-1", t.role === "user" ? "self-end" : "self-start")}>
              {/* What the person typed is shown as typed; an answer has its formatting drawn (bold, lists and so on), and an error is plain. */}
              <div className={cn("break-words border px-3 py-2 text-sm leading-relaxed", t.role === "user" ? "whitespace-pre-wrap border-primary/30 bg-primary/15" : t.failed ? "whitespace-pre-wrap border-destructive/50 bg-destructive/10" : "border-border bg-secondary")}>
                {t.replyTo && <div className="mb-1.5 line-clamp-2 border-l-2 border-primary/60 pl-2 text-xs text-muted-foreground">{t.replyTo.text}</div>}
                {t.role === "assistant" && !t.failed ? <TypedAnswer text={t.content} at={t.at ?? 0} onGrow={follow} /> : t.content}
              </div>
              {t.setup && onSetup && (
                <button type="button" onClick={onSetup} className="w-fit px-1 text-sm font-bold text-primary underline-offset-4 hover:underline">
                  {t.setup === "connect" ? "Connect OpenRouter" : t.setup === "model" ? "Choose another model" : "Reconnect your account"}
                </button>
              )}
              {/* Under each message, a row that shows while the message is pointed at (or has focus; on a touch screen, which has no pointing, always): what it looked at to answer, and the way to reply to it or copy it. The row keeps its place when it is not shown, so nothing moves. */}
              {!t.failed && (
                <div className={cn("flex items-center gap-3 px-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover/msg:opacity-100 [@media(hover:none)]:opacity-100", t.role === "user" && "justify-end")}>
                  {t.looked && t.looked.length > 0 && <p className="text-xs text-muted-foreground">Looked at your {[...new Set(t.looked.map((l) => LOOKED[l] ?? l))].join(", ")}</p>}
                  <button type="button" onClick={() => startReply(t)} aria-label={`Reply to this ${t.role === "assistant" ? "answer" : "message"}`} className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground">
                    <Reply className="size-3.5" aria-hidden /> Reply
                  </button>
                  <button type="button" onClick={() => void copy(i, t)} aria-label={`Copy this ${t.role === "assistant" ? "answer" : "message"}`} className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground">
                    {copied === i ? <Check className="size-3.5 text-primary" aria-hidden /> : <Copy className="size-3.5" aria-hidden />} {copied === i ? "Copied" : "Copy"}
                  </button>
                </div>
              )}
            </div>
          ))
        )}
        {busy && (
          <p className="flex items-center gap-2 self-start text-xs text-muted-foreground" role="status">
            <MarkLoader className="size-4" /> {name} is thinking
          </p>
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
        <ArrowDown className="size-3.5" aria-hidden /> Latest message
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
              <p className="font-bold">Replying to {replyTo.from === "assistant" ? `${name}'s answer` : "your message"}</p>
              <p className="line-clamp-2 text-muted-foreground">{replyTo.text}</p>
            </div>
            <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel the reply" className="grid size-6 shrink-0 place-items-center text-muted-foreground transition-colors hover:text-foreground">
              <X className="size-4" aria-hidden />
            </button>
          </div>
        )}
        {/* The box and the button meet with no gap, as in Replay's forms. */}
        <div className="flex">
          <div className="cut-bl h-11 min-w-0 flex-1">
            <Input ref={input} value={text} onChange={(e) => onText(e.target.value)} placeholder="Ask a question" aria-label="Your message" maxLength={2000} autoFocus className="h-full w-full rounded-none border-0 bg-transparent px-3 text-sm shadow-none focus-visible:ring-0" />
          </div>
          <Button type="submit" disabled={busy || !text.trim() || left === 0} className="cut-tr cut-primary h-11 shrink-0 rounded-none border-0 px-5 text-sm font-bold text-primary-foreground">
            Send
          </Button>
        </div>
      </form>
      <Modal open={pending.length > 0} onClose={reject} title="Confirm action">
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">{name} wants to do this. Review it, then confirm or reject.</p>
          <ul className="flex flex-col gap-2">
            {pending.map((a, i) => (
              <li key={i} className="rounded-md border border-border bg-secondary/40 px-3 py-2 text-sm">
                <div className="font-bold">{a.label}</div>
                {a.kind === "set_rules" && <div className="text-muted-foreground">Update the rules on this wallet.</div>}
                {a.kind === "add_watch" && <div className="text-muted-foreground">Start watching {a.wallet}.</div>}
                {a.kind === "remove_watch" && <div className="text-muted-foreground">Stop watching this wallet.</div>}
                {a.kind === "transfer" && (
                  <div className="mt-2 flex flex-col gap-1 text-muted-foreground">
                    <span>{a.mint ? `Token ${a.mint}` : "Native SOL"} · {a.recipients.length} recipient{a.recipients.length === 1 ? "" : "s"}</span>
                    {a.recipients.map((recipient, index) => (
                      <span key={`${recipient.to}-${index}`} className="break-all pl-2 text-xs">
                        {recipient.amount} to {recipient.to}
                      </span>
                    ))}
                  </div>
                )}
                {a.kind === "trade" && <div className="text-muted-foreground">{a.side === "buy" ? "Spend" : "Sell"} {a.amount} for {a.mint}.</div>}
              </li>
            ))}
          </ul>

          {needsWallet && (
            <div className="flex flex-col gap-2">
              {readOnlySources.length ? (
                <p className="border border-border bg-secondary/50 px-3 py-2 text-sm text-muted-foreground">This source is watch-only. Import it from the wallet menu before asking the CoTrader to transfer or trade. Importing proves control; each transaction still needs wallet approval.</p>
              ) : multipleSources ? (
                <p className="border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">These actions use different source wallets. Ask the CoTrader to handle one source wallet at a time so nothing is partially transferred.</p>
              ) : signerMatches && signer ? (
                <div className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm">
                  <span>Signing with <span className="font-bold">{signer.address.slice(0, 8)}…{signer.address.slice(-4)}</span></span>
                  <button type="button" onClick={disconnectSigner} className="text-xs text-muted-foreground hover:text-foreground">Disconnect</button>
                </div>
              ) : (
                <div className="flex flex-col gap-1">
                  <p className="text-sm text-muted-foreground">Connect the source wallet{requiredWallets[0] ? ` (${requiredWallets[0].slice(0, 8)}…${requiredWallets[0].slice(-4)})` : ""} to sign this transfer:</p>
                  {signer && <p className="text-xs text-muted-foreground">Currently connected: {signer.address.slice(0, 8)}…{signer.address.slice(-4)}</p>}
                  {wallets.length === 0 ? (
                    <p className="text-sm text-destructive">No wallet found in this browser. Install a Solana wallet to sign transactions.</p>
                  ) : wallets.map((w) => (
                    <button key={w.id} type="button" onClick={() => void connectSigner(w)} className="flex h-9 items-center gap-2 rounded-md border border-border px-3 text-left text-sm font-bold transition-colors hover:border-primary/50">
                      {w.icon ? <Image src={w.icon} alt="" width={20} height={20} unoptimized className="h-5 w-5" /> : null}
                      {w.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {actError && <p className="text-sm text-destructive">{actError}</p>}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={reject} disabled={acting}>Reject</Button>
            <Button type="button" onClick={() => void confirm()} disabled={acting || readOnlySources.length > 0 || (needsWallet && !signerMatches)}>
              {acting ? "Working…" : "Confirm"}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}


/** Where each CoTrader's chat window was last put and how big it was made, kept in this browser. */
const RECTS_KEY = "replay:agent-rects";
/** Which chats are pinned to the screen, kept in this browser so they are still there after a reload. */
const PINNED_KEY = "replay:agent-pinned";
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
function ChatWindow({ agent, agents, modal, wide, rect, z, pinned, fade, fadeLevel, canPin, turns, draft, left, attachPanel, onRect, onRaise, onPin, onClose, onChoose, onTurns, onText, onLeft, onReply, onSetup, onClear, onExpand }: WindowProps) {
  const [switching, setSwitching] = useState(false);
  // A drag or a resize in progress: what was taken hold of, where the pointer was, and the window then. The new size and place are worked out from these, not from the last one.
  const gesture = useRef<{ kind: "move" | Edge; px: number; py: number; start: Rect; last: Rect } | null>(null);

  const begin = (kind: "move" | Edge, e: React.PointerEvent<HTMLElement>) => {
    if (!wide || e.button !== 0) return;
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
    const g = gesture.current;
    if (!g) return;
    const dx = e.clientX - g.px;
    const dy = e.clientY - g.py;
    g.last = g.kind === "move" ? fit({ ...g.start, x: g.start.x + dx, y: g.start.y + dy }, viewport()) : resize(g.kind, g.start, dx, dy, viewport());
    onRect(g.last, false);
  };
  const finish = () => {
    const g = gesture.current;
    gesture.current = null;
    if (g) onRect(g.last, true);
  };

  const iconButton = "grid size-8 shrink-0 place-items-center text-muted-foreground transition-colors hover:text-foreground";
  return (
    <div
      ref={attachPanel}
      role="dialog"
      aria-modal={modal || undefined}
      aria-label={`Chat with ${agent.name}`}
      onPointerDownCapture={onRaise}
      style={wide ? { left: rect.x, top: rect.y, width: rect.w, height: rect.h, zIndex: z, ...(fade ? ({ "--fade": fadeLevel } as React.CSSProperties) : {}) } : undefined}
      className={cn("fixed flex flex-col border border-primary/50 bg-card", fade && "opacity-(--fade) transition-opacity duration-150 hover:opacity-100 focus-within:opacity-100 motion-reduce:transition-none", !wide && "inset-x-4 bottom-4 top-20 z-[81]")}
    >
      {wide && (
        <div className="flex h-5 shrink-0 items-center justify-center">
          <div role="presentation" aria-label="Drag to move the chat" onPointerDown={(e) => begin("move", e)} onPointerMove={track} onPointerUp={finish} onPointerCancel={finish} className="grid h-5 w-12 cursor-grab touch-none place-items-center text-muted-foreground transition-colors hover:text-foreground active:cursor-grabbing">
            <GripHorizontal className="size-4" aria-hidden />
          </div>
        </div>
      )}
      <div onPointerDown={(e) => begin("move", e)} onPointerMove={track} onPointerUp={finish} onPointerCancel={finish} className={cn("flex items-center gap-2 border-b border-border px-4 pb-3", wide ? "pt-0" : "pt-3", wide && "cursor-grab touch-none active:cursor-grabbing")}>
        {agents.length > 1 && !pinned ? (
          // With several CoTraders the name in the header is the way to change which one is talking (not in a pinned window: that one is its CoTrader's).
          <Popover open={switching} onOpenChange={setSwitching}>
            <PopoverTrigger asChild>
              <button type="button" aria-label={`Talking to ${agent.name}. Change CoTrader`} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                <AgentLogo logo={agent.logo} size={32} />
                <div className="min-w-0 flex-1">
                  <h2 className="flex items-center gap-1 text-sm font-bold">
                    <span className="truncate">{agent.name}</span>
                    <ChevronDown className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", switching && "rotate-180")} aria-hidden />
                  </h2>
                  {left !== null && <p className="truncate text-xs text-muted-foreground">{`${left} message${left === 1 ? "" : "s"} left today`}</p>}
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
            <AgentLogo logo={agent.logo} size={32} />
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-sm font-bold">{agent.name}</h2>
              {left !== null && <p className="truncate text-xs text-muted-foreground">{`${left} message${left === 1 ? "" : "s"} left today`}</p>}
            </div>
          </>
        )}
        {wide && (
          <Tip text={pinned ? "Unpin: the chat goes back to a dialog over the page" : canPin ? "Pin: keep this chat on the screen while you use the app" : `You can pin up to ${MAX_PINNED} chats. Unpin one first.`}>
          <button
            type="button"
            onClick={onPin}
            disabled={!pinned && !canPin}
            aria-pressed={pinned}
            aria-label={pinned ? "Unpin this chat" : "Pin this chat to the screen"}
            className={cn(iconButton, pinned && "text-primary", !pinned && !canPin && "opacity-40")}
          >
            <Pin className={cn("size-4", pinned && "fill-current")} aria-hidden />
          </button>
          </Tip>
        )}
        {turns.length > 0 && (
          <Tip text="Clear the conversation">
            <button type="button" onClick={onClear} aria-label="Clear the conversation" className={iconButton}>
              <Eraser className="size-4" aria-hidden />
            </button>
          </Tip>
        )}
        <Tip text="Open in a new window">
          <button type="button" onClick={onExpand} aria-label="Open the chat in a new window" className={iconButton}>
            <SquareArrowOutUpRight className="size-4" aria-hidden />
          </button>
        </Tip>
        <Tip text="Close">
          <button type="button" onClick={onClose} aria-label="Close the chat" className={iconButton}>
            <X className="size-4" aria-hidden />
          </button>
        </Tip>
      </div>

      <ChatThread key={agent.id} agentId={agent.id} name={agent.name} turns={turns} onTurns={onTurns} text={draft} onText={onText} left={left} onLeft={onLeft} onReply={onReply} onSetup={onSetup} />

      {wide && HANDLES.map((h) => <div key={h.edge} aria-hidden onPointerDown={(e) => begin(h.edge, e)} onPointerMove={track} onPointerUp={finish} onPointerCancel={finish} className={cn("absolute z-10 touch-none", h.className)} />)}
    </div>
  );
}

/**
 * The chat with the person's CoTraders: a button in the corner that opens a CoTrader's chat as a dialog over the dimmed page. On a wide screen the window can be dragged
 * and resized (between a smallest and a largest size), and pinned: a pinned chat stays on the screen over the page with no dimming, so the app can be used while it is open,
 * and up to five can be pinned (one for each CoTrader). On a phone the dialog is a sheet. Each CoTrader keeps its conversation and its unsent message while the app is open.
 * Everything it knows comes from the server, which lets it only read.
 */
export function AgentChat() {
  const [open, setOpen] = useState(false);
  // The dialog dims and blurs the page; the page does not scroll behind it. (A pinned chat does neither.)
  useScrollLock(open);
  const [agents, setAgents] = useState<Mine[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  // The chats pinned to the screen, in the order they were last used: the last is on top.
  const [pinned, setPinned] = useState<string[]>([]);
  const [scrolled, setScrolled] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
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
  // Where the chat grew from: the button that was clicked, or the corner where it sits. (Not set when a pinned chat is unpinned: it is already there.)
  const origin = useRef<DOMRect | null>(null);
  const skipGrow = useRef(false);
  const [wide, setWide] = useState(false);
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

  /** Brings a pinned chat to the front. */
  const raise = useCallback((id: string) => setPinned((p) => (p[p.length - 1] === id ? p : [...p.filter((x) => x !== id), id])), []);

  /** Opens a CoTrader's chat: its pinned window comes to the front when it has one, else it opens as a dialog. */
  const openFor = useCallback(
    (id: string) => {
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

  // Asking to chat (an id says which CoTrader) opens a chat, or leads to the Agents screen when there is none to talk to yet.
  const show = useCallback(
    (e: Event) => {
      if (agents.length === 0) return router.push("/agents");
      const id = (e as CustomEvent<{ id?: string }>).detail?.id;
      origin.current = null;
      openFor(id && agents.some((a) => a.id === id) ? id : (activeId ?? active?.id ?? agents[0].id));
    },
    [agents, router, openFor, activeId, active],
  );
  useEffect(() => {
    window.addEventListener(AGENT_EVENT, show);
    return () => window.removeEventListener(AGENT_EVENT, show);
  }, [show]);

  // Wide screens can drag, resize and pin; a phone gets the sheet. The remembered places are read once the browser is there.
  useEffect(() => {
    const q = window.matchMedia("(min-width: 768px)");
    const sync = () => setWide(q.matches);
    const id = setTimeout(() => {
      sync();
      rectsRef.current = readRects();
      setRects(rectsRef.current);
      setPinned(readPinned());
      pinsRead.current = true;
    }, 0);
    q.addEventListener("change", sync);
    // A smaller window of the browser pulls the chats back onto the screen (what is remembered is not changed until one is moved).
    const onResize = () => setRects((r) => ({ ...r }));
    window.addEventListener("resize", onResize);
    return () => {
      clearTimeout(id);
      q.removeEventListener("change", sync);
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
            setAgents(j.agents.filter((a) => !a.asleep));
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

  // The windows on the screen: the pinned ones (on a wide screen) in their order, and the dialog if one is open and not pinned.
  const dialogId = open && active ? active.id : null;
  const shown = [...(wide ? livePinned : []), ...(dialogId && !(wide && isPinned(dialogId)) ? [dialogId] : [])];
  useEffect(() => {
    visible.current = new Set(shown);
    setOpenChats([...shown].sort());
  });
  useEffect(() => () => setOpenChats(NO_CHATS), []);
  // The conversations are shared with the search, which finds a message in them.
  useEffect(() => {
    setChatLog(agents.filter((a) => (talks[a.id]?.length ?? 0) > 0).map((a) => ({ agentId: a.id, name: a.name, turns: talks[a.id] })));
  }, [agents, talks]);
  useEffect(() => () => setChatLog(NO_LOG), []);

  /** An answer that comes while its chat is not on the screen is announced, and tapping the message brings the chat back. */
  const announce = (a: Mine, reply: string) => {
    if (visible.current.has(a.id) || !settings.popups) return;
    pushToast({
      id: `reply:${a.id}:${clock()}`,
      title: `${a.name} replied`,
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

  /** The box the chat grows out of and shrinks back into: the button that was clicked, else the corner where the button sits. */
  const cornerRect = () => {
    const edge = window.innerWidth >= 768 ? 24 : 16;
    return new DOMRect(window.innerWidth - edge - 56, window.innerHeight - edge - 56, 56, 56);
  };
  const flip = (to: DOMRect, from: DOMRect) => `translate(${from.left + from.width / 2 - (to.left + to.width / 2)}px, ${from.top + from.height / 2 - (to.top + to.height / 2)}px) scale(${from.width / to.width}, ${from.height / to.height})`;

  // Opening: the dialog starts as the button and grows into place.
  useLayoutEffect(() => {
    const el = dialogId ? panels.current[dialogId] : null;
    if (!open || !el || motionReduced()) return;
    if (skipGrow.current) {
      skipGrow.current = false;
      return;
    }
    el.animate([{ transform: flip(el.getBoundingClientRect(), origin.current ?? cornerRect()), opacity: 0.2 }, { transform: "none", opacity: 1 }], { duration: 340, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps -- it runs when the dialog opens, not each time the rest changes

  /** Closes a chat: a pinned one goes at once; the dialog shrinks back into the button first. */
  function closeChat(id: string) {
    setAsking(null);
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

  // The button's width is whole pixels (the words are measured and rounded up, and every margin is in pixels), so the picture's edges fall on pixel rows and columns and its
  // 1px border is drawn at full strength. A fraction of a pixel anywhere puts it between two columns of pixels, and it looks dull.
  useLayoutEffect(() => {
    const el = label.current;
    if (!el) return;
    el.style.width = "";
    el.style.width = `${Math.ceil(el.scrollWidth)}px`;
  }, [name, open, fab]);

  // Nothing floats over the page until the person has created a CoTrader.
  if (!active || !fab) return null;
  // On a CoTrader's own chat screen the button would only point at itself.
  // Nor when the default CoTrader's chat is already on the screen, pinned. (Other chats on the screen do not hide it: it opens the default one.)
  const showButton = !open && settings.chatButton && !pathname.startsWith("/chat/") && !(wide && isPinned(fab.id));

  const windowFor = (id: string, order: number) => {
    const agent = agents.find((a) => a.id === id);
    if (!agent) return null;
    const pinnedNow = wide && isPinned(id);
    return (
      <ChatWindow
        key={id}
        agent={agent}
        agents={agents}
        modal={!pinnedNow}
        wide={wide}
        rect={wide ? (rects[id] ? adapt(rects[id], viewport()) : defaultRect(order, viewport())) : { x: 0, y: 0, w: 0, h: 0 }}
        z={pinnedNow ? 60 + livePinned.indexOf(id) : 81}
        pinned={pinnedNow}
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
        onRaise={() => pinnedNow && raise(id)}
        onPin={() => togglePin(id)}
        onClose={() => requestClose(id)}
        onChoose={(next) => (wide && isPinned(next) ? (raise(next), setOpen(false)) : setActiveId(next))}
        onTurns={(t) => setTalks((all) => ({ ...all, [id]: t }))}
        onText={(t) => setDrafts((all) => ({ ...all, [id]: t }))}
        onLeft={setLeft}
        onReply={(r) => announce(agent, r)}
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
          const opened = window.open(`/chat/${id}`, `replay-chat-${id}`);
          if (!opened) {
            pushToast({ id: `chat-window-blocked:${clock()}`, title: "The chat didn't open in a new tab", body: "Your browser blocked it. Allow pop-ups for this site and try again.", tone: "bad", kind: "info", silent: true });
            return;
          }
          setTimeout(() => closeChat(id), 400);
        }}
      />
    );
  };

  return (
    <>
      {showButton && (
        // The cut-corner button sets its own position, so the fixed place is the wrapper's.
        <div className="group/chat fixed bottom-4 right-4 z-40 md:bottom-6 md:right-6">
          {/* Shows on hover or focus, at the top right: hides the button, and the toast says where it comes back. */}
          <button
            type="button"
            aria-label="Hide the floating action button"
            title="Hide the floating action button"
            onClick={() => {
              set({ chatButton: false });
              pushToast({ id: `chat-button-hidden:${clock()}`, title: "Floating action button hidden", body: "You can show it again under CoTrader in Settings.", tone: "good", kind: "info", href: "/settings", silent: true });
            }}
            className="absolute -right-2 -top-2 z-10 grid size-6 place-items-center border border-border bg-card text-muted-foreground opacity-0 transition-[opacity,color,background-color,border-color] hover:border-destructive hover:bg-destructive hover:text-white focus-visible:opacity-100 group-hover/chat:opacity-100"
          >
            <X className="size-3.5" aria-hidden />
          </button>
          <button type="button" onClick={(e) => { origin.current = e.currentTarget.getBoundingClientRect(); openFor(fab.id); }} aria-label={`Chat with ${name}`} className={cn("cut-btn group flex items-center transition-[padding] duration-300 motion-reduce:transition-none", scrolled ? "p-0 hover:p-[4px] focus-visible:p-[4px]" : "p-[4px]")}>
            {/* The margin is 4px, not 0.25rem (3.5px here): the picture is 46px, so a half-pixel margin put its top and bottom edges between two rows of pixels and its 1px border was drawn at half strength, which looked dull. */}
            {/* Smoke and chevrons drift across the button while it is open and not pointed at. It sits above the button's own fill and under the picture and the words, and is
                clipped to the button's cut corners. */}
            <span aria-hidden className={cn("fab-fx pointer-events-none absolute inset-0 z-0 transition-opacity duration-300 [clip-path:polygon(0_0,calc(100%-var(--cut-in))_0,100%_var(--cut-in),100%_100%,var(--cut-in)_100%,0_calc(100%-var(--cut-in)))]", scrolled ? "opacity-0" : "opacity-100 group-hover:opacity-0 group-focus-visible:opacity-0")} />
            {/* The picture sits in a 1px frame in the border colour, cut at its bottom-left corner (and its top-right while the button is folded to just the picture). The frame
                and the picture are cut on parallel diagonals, the picture's a little inside the frame's, so the frame shows as a border along the diagonal as well as the straight
                sides, where a border on the image itself would stop at the cut. While the button is open, the picture's cut is 8.66px, not the button's 11px: the picture's corner is 4px in from the button's on both axes, which
                would leave the two slants 4 x 1.41 = 5.66px apart; trimming the cut brings them to 4px, the same as the top, left and bottom. It fills the button inside its 1px edge while the button is folded, and shrinks to leave a 4px margin
                when it opens. */}
            <span className={cn("relative block shrink-0 bg-border p-px transition-[clip-path,width,height] duration-300 [clip-path:polygon(0_0,calc(100%_-_var(--tr))_0,100%_var(--tr),100%_100%,var(--bl)_100%,0_calc(100%_-_var(--bl)))] motion-reduce:transition-none", scrolled ? "size-[54px] [--tr:11px] [--tri:10.4px] [--bl:11px] [--bli:10.4px] group-hover:size-[46px] group-hover:[--tr:0px] group-hover:[--tri:0px] group-hover:[--bl:8.66px] group-hover:[--bli:8.07px] group-focus-visible:size-[46px] group-focus-visible:[--tr:0px] group-focus-visible:[--tri:0px] group-focus-visible:[--bl:8.66px] group-focus-visible:[--bli:8.07px]" : "size-[46px] [--tr:0px] [--tri:0px] [--bl:8.66px] [--bli:8.07px]")}>
              <span className="block size-full [clip-path:polygon(0_0,calc(100%_-_var(--tri))_0,100%_var(--tri),100%_100%,var(--bli)_100%,0_calc(100%_-_var(--bli)))]">
                <AgentLogo logo={fab.logo} size={52} fill className="border-0" />
              </span>
            </span>
            <span ref={label} className={cn("relative overflow-hidden whitespace-nowrap text-sm font-bold transition-[max-width,margin,opacity] duration-300 motion-reduce:transition-none", scrolled ? "ml-0 max-w-0 opacity-0 group-hover:ml-[12px] group-hover:mr-[18px] group-hover:max-w-[19rem] group-hover:opacity-100 group-focus-visible:ml-[12px] group-focus-visible:mr-[18px] group-focus-visible:max-w-[19rem] group-focus-visible:opacity-100" : "ml-[12px] mr-[18px] max-w-[19rem] opacity-100")}>Chat with {name}</span>
          </button>
        </div>
      )}

      {/* Behind the dialog the page is dimmed and blurred like behind any dialog; a click on it asks to close. A pinned chat has no backdrop. */}
      {dialogId && !(wide && isPinned(dialogId)) && <div aria-hidden onClick={() => requestClose(dialogId)} className={cn("fixed inset-0 z-[80] touch-none bg-background/80 backdrop-blur-sm transition-opacity duration-200 animate-in fade-in-0", closing && "opacity-0")} />}

      {shown.map((id, order) => windowFor(id, order))}

      <Modal open={asking !== null} onClose={() => setAsking(null)} title="Close the chat?">
        <p className="text-sm leading-relaxed text-muted-foreground">You have a message you haven&apos;t sent. It stays in the box, so it will be there when you open the chat again.</p>
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button type="button" onClick={() => setAsking(null)} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">
            Keep typing
          </button>
          <button type="button" onClick={() => asking !== null && closeChat(asking)} className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold">
            Close the chat
          </button>
        </div>
      </Modal>
    </>
  );
}
