"use client";

import { ArrowDown, Check, ChevronDown, Copy, Eraser, Maximize2, Reply, X } from "lucide-react";
import { useSettings } from "@/components/SettingsProvider";
import { useScrollLock } from "@/components/useScrollLock";
import { pushToast } from "@/lib/toasts.ts";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AgentLogo } from "@/components/AgentLogo";
import { TypedAnswer } from "@/components/TypedAnswer";
import { parseMarkdown, plainDocument, plainText } from "@/lib/agent/markdown.ts";
import { Modal } from "@/components/kit/Modal";
import { MarkLoader } from "@/components/MarkLoader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { motionReduced } from "@/lib/settings.ts";
import { cn } from "@/lib/utils";

/** The event that opens the chat from anywhere (the Agent screen, search). */
export const AGENT_EVENT = "replay:agent";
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
const POS_KEY = "replay:agent-pos";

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

/** The panel's size on a wide screen, to keep it inside the window when it is dragged. */
const PANEL_W = 384;
const EDGE = 8;

function readPos(): { x: number; y: number } | null {
  try {
    const raw = JSON.parse(localStorage.getItem(POS_KEY) ?? "null") as { x?: unknown; y?: unknown } | null;
    return raw && typeof raw.x === "number" && typeof raw.y === "number" ? { x: raw.x, y: raw.y } : null;
  } catch {
    return null;
  }
}

const clamp = (p: { x: number; y: number }) => ({ x: Math.min(Math.max(EDGE, p.x), Math.max(EDGE, window.innerWidth - PANEL_W - EDGE)), y: Math.min(Math.max(EDGE, p.y), Math.max(EDGE, window.innerHeight - 120)) });

/**
 * The conversation itself: the answers so far, what it is doing, and the box to ask in. The panel and the window of its own both use it, so they read and behave the
 * same. The turns live with whoever holds this, so the panel can keep one conversation for each CoTrader.
 */
export function ChatThread({ agentId, name, turns, onTurns, text, onText, left, onLeft, onReply, onSetup }: { agentId: string; name: string; turns: Turn[]; onTurns: (turns: Turn[]) => void; /** What is typed in the box and not sent yet, held by the caller so it survives closing the chat. */ text: string; onText: (text: string) => void; left: number | null; onLeft: (left: number) => void; /** Told when an answer has arrived, so the caller can say so if the chat is no longer on screen. */ onReply?: (reply: string) => void; /** Takes the person to where an account is connected, from the link under an answer that failed for want of one. */ onSetup?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [replyTo, setReplyTo] = useState<Quote | null>(null);
  const [away, setAway] = useState(false);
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
      const j = (await res.json().catch(() => ({}))) as { reply?: string; looked?: string[]; left?: number; error?: string; setup?: string };
      if (typeof j.left === "number") onLeft(j.left);
      if (res.ok && j.reply) {
        onTurns([...next, { role: "assistant", content: j.reply, looked: j.looked, at: clock() }]);
        onReply?.(j.reply);
      }
      else onTurns([...next, { role: "assistant", content: j.error ?? "Your CoTrader can't be reached right now. Try again in a moment.", failed: true, setup: j.setup === "connect" || j.setup === "reconnect" || j.setup === "model" ? j.setup : undefined }]);
    } catch {
      onTurns([...next, { role: "assistant", content: "Your CoTrader can't be reached right now. Try again in a moment.", failed: true }]);
    } finally {
      setBusy(false);
    }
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
    </>
  );
}

/**
 * The chat with the person's CoTrader: a button in the corner that opens a panel they can drag anywhere on a wide screen (on a phone it is a sheet over the page). It
 * stays open and keeps the conversation while they move between screens. Everything it knows comes from the server, which lets it only read.
 */
export function AgentChat() {
  const [open, setOpen] = useState(false);
  // The dialog dims and blurs the page; the page does not scroll behind it.
  useScrollLock(open);
  const [agents, setAgents] = useState<Mine[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const { settings, set } = useSettings();
  const [left, setLeft] = useState<number | null>(null);
  // Each CoTrader keeps its own conversation while the app is open.
  const [talks, setTalks] = useState<Record<string, Turn[]>>({});
  // What is typed and not sent, for each CoTrader: it stays when the chat is closed and comes back with it.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [asking, setAsking] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [closing, setClosing] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  const openRef = useRef(false);
  // Where the chat grew from: the button that was clicked, or the corner where it sits.
  const origin = useRef<DOMRect | null>(null);
  const [wide, setWide] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const loaded = useRef(false);

  // The button carries its words at the top of a page and folds down to the picture once the page is scrolled. The capture flag hears a scrolling box inside the page too.
  useEffect(() => {
    const onScroll = (e: Event) => {
      const t = e.target;
      const top = t instanceof HTMLElement ? t.scrollTop : window.scrollY;
      setScrolled(top > 40);
    };
    window.addEventListener("scroll", onScroll, true);
    return () => window.removeEventListener("scroll", onScroll, true);
  }, []);

  // The chat opens with the default CoTrader until another is picked in the panel.
  const active = agents.find((a) => a.id === activeId) ?? agents.find((a) => a.isDefault) ?? agents[0] ?? null;
  const name = active?.name ?? "CoTrader";
  const turns = (active ? talks[active.id] : undefined) ?? NONE;

  const choose = useCallback((id: string) => setActiveId(id), []);

  // Asking to chat (an id says which CoTrader) opens the panel, or leads to the Agents screen when there is none to talk to yet.
  const show = useCallback(
    (e: Event) => {
      if (agents.length === 0) return router.push("/agents");
      const id = (e as CustomEvent<{ id?: string }>).detail?.id;
      if (id && agents.some((a) => a.id === id)) choose(id);
      origin.current = null;
      setOpen(true);
    },
    [agents, router, choose],
  );
  useEffect(() => {
    window.addEventListener(AGENT_EVENT, show);
    return () => window.removeEventListener(AGENT_EVENT, show);
  }, [show]);

  // Wide screens can drag the panel; a phone gets the sheet. The saved place is read once the browser is there.
  useEffect(() => {
    const q = window.matchMedia("(min-width: 768px)");
    const sync = () => setWide(q.matches);
    const id = setTimeout(() => {
      sync();
      const saved = readPos();
      if (saved) setPos(clamp(saved));
    }, 0);
    q.addEventListener("change", sync);
    const onResize = () => setPos((p) => (p ? clamp(p) : p));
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

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  /** An answer that comes after the dialog was closed is announced, and tapping the message brings the chat back. */
  const announce = (a: Mine, reply: string) => {
    if (openRef.current || !settings.popups) return;
    pushToast({
      id: `reply:${a.id}:${Date.now()}`,
      title: `${a.name} replied`,
      body: reply,
      tone: "good",
      kind: "info",
      silent: true,
      onOpen: () => {
        choose(a.id);
        origin.current = null;
        setOpen(true);
      },
    });
  };

  const draft = active ? (drafts[active.id] ?? "") : "";

  /** The box the chat grows out of and shrinks back into: the button that was clicked, else the corner where the button sits. */
  const cornerRect = () => {
    const edge = window.innerWidth >= 768 ? 24 : 16;
    return new DOMRect(window.innerWidth - edge - 56, window.innerHeight - edge - 56, 56, 56);
  };
  const flip = (to: DOMRect, from: DOMRect) => `translate(${from.left + from.width / 2 - (to.left + to.width / 2)}px, ${from.top + from.height / 2 - (to.top + to.height / 2)}px) scale(${from.width / to.width}, ${from.height / to.height})`;

  // Opening: the panel starts as the button and grows into place.
  useLayoutEffect(() => {
    const el = panelRef.current;
    if (!open || !el || motionReduced()) return;
    el.animate([{ transform: flip(el.getBoundingClientRect(), origin.current ?? cornerRect()), opacity: 0.2 }, { transform: "none", opacity: 1 }], { duration: 340, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
  }, [open]);

  /** Shrinks back into the button, then closes. */
  function close() {
    const el = panelRef.current;
    setAsking(false);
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
  function requestClose() {
    if (draft.trim()) setAsking(true);
    else close();
  }

  // Escape closes like the X does, and a typed message is not lost to a reload by accident.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !asking) requestClose();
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

  function startDrag(e: React.PointerEvent<HTMLDivElement>) {
    if (!wide || (e.target as HTMLElement).closest("button")) return;
    const box = e.currentTarget.parentElement!.getBoundingClientRect();
    drag.current = { dx: e.clientX - box.left, dy: e.clientY - box.top };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function moveDrag(e: React.PointerEvent<HTMLDivElement>) {
    if (drag.current) setPos(clamp({ x: e.clientX - drag.current.dx, y: e.clientY - drag.current.dy }));
  }
  function endDrag() {
    if (!drag.current) return;
    drag.current = null;
    try {
      if (pos) localStorage.setItem(POS_KEY, JSON.stringify(pos));
    } catch {
      /* the place just is not remembered */
    }
  }

  // The button's width is whole pixels (the words are measured and rounded up, and every margin is in pixels), so the picture's edges fall on pixel rows and columns and its
  // 1px border is drawn at full strength. A fraction of a pixel anywhere puts it between two columns of pixels, and it looks dull.
  useLayoutEffect(() => {
    const el = label.current;
    if (!el) return;
    el.style.width = "";
    el.style.width = `${Math.ceil(el.scrollWidth)}px`;
  }, [name, open, active]);

  // Nothing floats over the page until the person has created a CoTrader.
  if (!active) return null;
  // On a CoTrader's own chat screen the button would only point at itself.
  if (!open && (!settings.chatButton || pathname.startsWith("/chat/"))) return null;
  if (!open) {
    return (
      // The cut-corner button sets its own position, so the fixed place is the wrapper's.
      <div className="group/chat fixed bottom-4 right-4 z-40 md:bottom-6 md:right-6">
        {/* Shows on hover or focus, at the top right: hides the button, and the toast says where it comes back. */}
        <button
          type="button"
          aria-label="Hide the floating action button"
          title="Hide the floating action button"
          onClick={() => {
            set({ chatButton: false });
            pushToast({ id: `chat-button-hidden:${Date.now()}`, title: "Floating action button hidden", body: "You can show it again under CoTrader in Settings.", tone: "good", kind: "info", href: "/settings", silent: true });
          }}
          className="absolute -right-2 -top-2 z-10 grid size-6 place-items-center border border-border bg-card text-muted-foreground opacity-0 transition-[opacity,color,background-color,border-color] hover:border-destructive hover:bg-destructive hover:text-white focus-visible:opacity-100 group-hover/chat:opacity-100"
        >
          <X className="size-3.5" aria-hidden />
        </button>
        <button type="button" onClick={(e) => { origin.current = e.currentTarget.getBoundingClientRect(); setOpen(true); }} aria-label={`Chat with ${name}`} className={cn("cut-btn group flex items-center transition-[padding] duration-300 motion-reduce:transition-none", scrolled ? "p-0 hover:p-[4px] focus-visible:p-[4px]" : "p-[4px]")}>
          {/* The margin is 4px, not 0.25rem (3.5px here): the picture is 46px, so a half-pixel margin put its top and bottom edges between two rows of pixels and its 1px border was drawn at half strength, which looked dull. */}
          {/* Smoke and chevrons drift across the button while it is open and not pointed at. It sits above the button's own fill and under the picture and the words, and is
              clipped to the button's cut corners. */}
          <span aria-hidden className={cn("fab-fx pointer-events-none absolute inset-0 z-0 transition-opacity duration-300 [clip-path:polygon(0_0,calc(100%-var(--cut-in))_0,100%_var(--cut-in),100%_100%,var(--cut-in)_100%,0_calc(100%-var(--cut-in)))]", scrolled ? "opacity-0" : "opacity-100 group-hover:opacity-0 group-focus-visible:opacity-0")} />
          {/* The picture sits in a 1px frame in the border colour, cut at its bottom-left corner (and its top-right while the button is folded to just the picture). The frame
              and the picture are cut on parallel diagonals, the picture's a little inside the frame's, so the frame shows as a border along the diagonal as well as the straight
              sides, where a border on the image itself would stop at the cut. While the button is open, the picture's cut is 8.66px, not the button's 11px: the picture's corner is 4px in from the button's on both axes, which
              would leave the two slants 4 x 1.41 = 5.66px apart; trimming the cut brings them to 4px, the same as the top, left and bottom. It fills the button inside its 1px edge while the button is folded, and shrinks to leave a 4px margin
              when it opens. The margin is 4px, not 0.25rem (3.5px here): the picture is 46px, so a half-pixel margin put its edges between two rows of pixels and its border was drawn at half strength. */}
          <span className={cn("relative block shrink-0 bg-border p-px transition-[clip-path,width,height] duration-300 [clip-path:polygon(0_0,calc(100%_-_var(--tr))_0,100%_var(--tr),100%_100%,var(--bl)_100%,0_calc(100%_-_var(--bl)))] motion-reduce:transition-none", scrolled ? "size-[54px] [--tr:11px] [--tri:10.4px] [--bl:11px] [--bli:10.4px] group-hover:size-[46px] group-hover:[--tr:0px] group-hover:[--tri:0px] group-hover:[--bl:8.66px] group-hover:[--bli:8.07px] group-focus-visible:size-[46px] group-focus-visible:[--tr:0px] group-focus-visible:[--tri:0px] group-focus-visible:[--bl:8.66px] group-focus-visible:[--bli:8.07px]" : "size-[46px] [--tr:0px] [--tri:0px] [--bl:8.66px] [--bli:8.07px]")}>
            <span className="block size-full [clip-path:polygon(0_0,calc(100%_-_var(--tri))_0,100%_var(--tri),100%_100%,var(--bli)_100%,0_calc(100%_-_var(--bli)))]">
              <AgentLogo logo={active.logo} size={52} fill className="border-0" />
            </span>
          </span>
          <span ref={label} className={cn("relative overflow-hidden whitespace-nowrap text-sm font-bold transition-[max-width,margin,opacity] duration-300 motion-reduce:transition-none", scrolled ? "ml-0 max-w-0 opacity-0 group-hover:ml-[12px] group-hover:mr-[18px] group-hover:max-w-[19rem] group-hover:opacity-100 group-focus-visible:ml-[12px] group-focus-visible:mr-[18px] group-focus-visible:max-w-[19rem] group-focus-visible:opacity-100" : "ml-[12px] mr-[18px] max-w-[19rem] opacity-100")}>Chat with {name}</span>
        </button>
      </div>
    );
  }

  const placed = wide && pos ? { left: pos.x, top: pos.y } : undefined;
  return (
    <>
      {/* Behind the panel, the page is dimmed and blurred like behind any dialog; a click on it asks to close. */}
      <div aria-hidden onClick={requestClose} className={cn("fixed inset-0 z-[80] touch-none bg-background/80 backdrop-blur-sm transition-opacity duration-200 animate-in fade-in-0", closing && "opacity-0")} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Chat with ${name}`}
        style={placed}
        className={cn("fixed z-[81] flex flex-col border border-primary/50 bg-card", placed ? "h-[min(34rem,calc(100dvh-4rem))] w-96" : "inset-x-4 bottom-4 top-20 md:inset-x-auto md:bottom-6 md:right-6 md:top-auto md:h-[min(34rem,calc(100dvh-6rem))] md:w-96")}
      >
      <div onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag} className={cn("flex items-center gap-2 border-b border-border px-4 py-3", wide && "cursor-grab touch-none active:cursor-grabbing")}>
        {agents.length > 1 ? (
          // With several CoTraders the name in the header is the way to change which one is talking.
          <Popover open={switching} onOpenChange={setSwitching}>
            <PopoverTrigger asChild>
              <button type="button" aria-label={`Talking to ${name}. Change CoTrader`} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                <AgentLogo logo={active.logo} size={32} />
                <div className="min-w-0 flex-1">
                  <h2 className="flex items-center gap-1 text-sm font-bold">
                    <span className="truncate">{name}</span>
                    <ChevronDown className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", switching && "rotate-180")} aria-hidden />
                  </h2>
                  {left !== null && <p className="truncate text-xs text-muted-foreground">{`${left} message${left === 1 ? "" : "s"} left today`}</p>}
                </div>
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-64 gap-0 rounded-none border border-border bg-card p-1 shadow-none ring-0">
              {agents.map((a) => (
                <button key={a.id} type="button" onClick={() => { choose(a.id); setSwitching(false); }} className={cn("flex h-12 w-full items-center gap-3 px-2 text-left text-sm transition-colors hover:bg-secondary", a.id === active.id && "bg-secondary")}>
                  <AgentLogo logo={a.logo} size={32} />
                  <span className="min-w-0 flex-1 truncate font-bold">{a.name}</span>
                  {a.id === active.id && <Check className="size-4 shrink-0 text-primary" aria-hidden />}
                </button>
              ))}
            </PopoverContent>
          </Popover>
        ) : (
          <>
            <AgentLogo logo={active.logo} size={32} />
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-sm font-bold">{name}</h2>
              {left !== null && <p className="truncate text-xs text-muted-foreground">{`${left} message${left === 1 ? "" : "s"} left today`}</p>}
            </div>
          </>
        )}
        {turns.length > 0 && (
          <button type="button" onClick={() => setTalks((all) => ({ ...all, [active.id]: [] }))} aria-label="Clear the conversation" title="Clear the conversation" className="grid size-8 shrink-0 place-items-center text-muted-foreground transition-colors hover:text-foreground">
            <Eraser className="size-4" aria-hidden />
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            // The page opens first, in a new tab; only once it has, the dialog here folds away. If the browser refuses, the dialog stays and says why.
            const opened = window.open(`/chat/${active.id}`, `replay-chat-${active.id}`);
            if (!opened) {
              pushToast({ id: `chat-window-blocked:${Date.now()}`, title: "The chat didn't open in a new tab", body: "Your browser blocked it. Allow pop-ups for this site and try again.", tone: "bad", kind: "info", silent: true });
              return;
            }
            setTimeout(close, 400);
          }}
          aria-label="Open the chat in a new window"
          title="Open in a new window"
          className="grid size-8 shrink-0 place-items-center text-muted-foreground transition-colors hover:text-foreground"
        >
          <Maximize2 className="size-4" aria-hidden />
        </button>
        <button type="button" onClick={requestClose} aria-label="Close the chat" className="grid size-8 shrink-0 place-items-center text-muted-foreground transition-colors hover:text-foreground">
          <X className="size-4" aria-hidden />
        </button>
      </div>

      <ChatThread key={active.id} agentId={active.id} name={name} turns={turns} onTurns={(t) => setTalks((all) => ({ ...all, [active.id]: t }))} text={draft} onText={(t) => setDrafts((all) => ({ ...all, [active.id]: t }))} left={left} onLeft={setLeft} onReply={(r) => announce(active, r)} onSetup={() => {
            close();
            // Already on the Agents screen: just ask the card. Anywhere else: go there, and it opens on arrival.
            if (pathname === "/agents") window.dispatchEvent(new Event(CONNECTION_EVENT));
            else router.push("/agents?setup=chat");
          }} />
      </div>

      <Modal open={asking} onClose={() => setAsking(false)} title="Close the chat?">
        <p className="text-sm leading-relaxed text-muted-foreground">You have a message you haven&apos;t sent. It stays in the box, so it will be there when you open the chat again.</p>
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button type="button" onClick={() => setAsking(false)} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">
            Keep typing
          </button>
          <button type="button" onClick={close} className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold">
            Close the chat
          </button>
        </div>
      </Modal>
    </>
  );
}
