"use client";

import { Bot, ChevronDown, Ellipsis, Info, MessagesSquare, Plug, Plus, Shuffle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AGENT_EVENT, AGENT_PROFILE_EVENT, CONNECTION_EVENT, useOpenChats } from "@/components/AgentChat";
import { AgentLogo } from "@/components/AgentLogo";
import { Hint } from "@/components/Hint";
import { BotIcon } from "@/components/kit/BotIcon";
import { EmptyState, Pill, Section, SettingRow, Toggle } from "@/components/kit/kit";
import { Modal } from "@/components/kit/Modal";
import { Zzz } from "@/components/kit/Zzz";
import { Marquee } from "@/components/kit/Marquee";
import { MarkLoader } from "@/components/MarkLoader";
import { AgentSkeleton } from "@/components/skeletons";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { OPENROUTER_URL, DEFAULT_MODEL } from "@/lib/agent/provider.ts";
import { shrink } from "@/lib/shrinkImage.ts";
import { pushToast } from "@/lib/toasts.ts";
import { DEFAULT_PROFILE, DEFAULT_SCOPE, MAX_NAME, MAX_PERSONALITY, nameTaken, newSeed, nextName, TONES, type Agent, type AgentProfile, type AgentScope, type Tone } from "@/lib/agent/profile.ts";
import { cn } from "@/lib/utils";

export const TONE_TEXT: Record<Tone, { label: string; text: string }> = {
  calm: { label: "Calm", text: "Steady, especially when a position is down." },
  direct: { label: "Direct", text: "Short, with the answer first." },
  encouraging: { label: "Encouraging", text: "Warm, but never hides a loss." },
};

interface Loaded {
  agents: Agent[];
  left: number;
  limit: number;
  max: number;
  available: boolean;
  /** The person's own model account, without its key. */
  provider: { kind: "openrouter" | "custom"; baseUrl: string; model: string } | null;
  /** Whether this server can keep a person's key, so connecting an account is possible. */
  canConnect: boolean;
}


const openChat = (id: string) => window.dispatchEvent(new CustomEvent(AGENT_EVENT, { detail: { id } }));

/** The Agents screen: the person's CoTraders, a way to make another, and to change, delete or chat with each. What a CoTrader may do is fixed, so this only sets its picture, name and manner. */
export function AgentPanel() {
  const opened = useOpenChats();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [editing, setEditing] = useState<{ agent: Agent | null } | null>(null);
  const [deleting, setDeleting] = useState<Agent | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [version, setVersion] = useState(0);

  // Back from OpenRouter: say how it went, and clear the note from the address.
  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get("connect");
    if (result !== "connected" && result !== "failed") return;
    window.history.replaceState(null, "", window.location.pathname);
    pushToast(result === "connected" ? { id: `connect:${Date.now()}`, title: "OpenRouter connected", body: "Your chats now use your own account.", tone: "good", kind: "info", silent: true } : { id: `connect:${Date.now()}`, title: "OpenRouter wasn't connected", body: "Try again, or use another provider.", tone: "bad", kind: "info", silent: true });
  }, []);

  // Asked when the screen opens, and again whenever something is created, changed or deleted.
  useEffect(() => {
    let alive = true;
    fetch("/api/agent", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<Loaded>) : Promise.reject(new Error("failed"))))
      .then((j) => {
        if (!alive) return;
        setLoaded(j);
        setError(null);
        // "/agents?create=1" (the Overview's button) opens the dialog to make one straight away, and then drops the mark from the address so a reload does not open it again.
        if (new URLSearchParams(window.location.search).get("create") === "1") {
          window.history.replaceState(null, "", window.location.pathname);
          if (j.agents.length < j.max) setEditing({ agent: null });
        }
      })
      .catch(() => alive && setError("Your CoTraders couldn't be loaded. Refresh to try again."));
    return () => {
      alive = false;
    };
  }, [version]);

  if (!loaded) return error ? <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">{error}</p> : <AgentSkeleton />;

  const full = loaded.agents.length >= loaded.max;
  const create = (
    <button type="button" onClick={() => setEditing({ agent: null })} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-5 text-sm font-bold">
      <Plus className="size-4" aria-hidden /> Create a CoTrader
    </button>
  );
  async function makeDefault(id: string) {
    setError(null);
    try {
      const res = await fetch(`/api/agent/${id}/default`, { method: "POST" });
      if (!res.ok) throw new Error("failed");
      changed();
    } catch {
      setError("It couldn't be made the default. Try again.");
    }
  }
  const changed = () => {
    setEditing(null);
    setVersion((v) => v + 1);
    window.dispatchEvent(new Event(AGENT_PROFILE_EVENT));
  };

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      {/* Chat is off until there is a model behind it: said once, up by the title, with the way to fix it when there is one. Nothing is said before the person has a CoTrader to chat with. */}
      {!loaded.available && loaded.agents.length > 0 && (
        <div className="-mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <Hint text={loaded.canConnect ? "Chat isn't turned on yet. Connect your own account to start chatting with your CoTraders." : "Chat isn't available right now."} className="inline-flex items-center gap-1.5 no-underline">
            <Info className="size-4 text-muted-foreground" aria-hidden />
            <span className="underline decoration-muted-foreground/50 decoration-dotted underline-offset-4">Chat is off</span>
          </Hint>
          {loaded.canConnect && (
            <button type="button" onClick={() => window.dispatchEvent(new Event(CONNECTION_EVENT))} className="font-bold text-primary underline-offset-4 hover:underline">
              Set up chat
            </button>
          )}
        </div>
      )}
      <Section title="Your CoTraders" icon={Bot} action={loaded.agents.length > 0 && !full ? <button type="button" onClick={() => setEditing({ agent: null })} className="inline-flex h-8 items-center gap-1.5 text-sm font-bold text-primary underline-offset-4 hover:underline"><Plus className="size-4" aria-hidden /> Create another</button> : undefined}>
        {loaded.agents.length === 0 ? (
          <EmptyState icon={BotIcon} title="No CoTraders yet" action={create}>Give it a name and personality. It reads your wallets, positions, trades and alerts and answers in plain words.</EmptyState>
        ) : (
          <ul>
            {loaded.agents.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-border/60 px-4 py-4 last:border-b-0">
                <AgentLogo logo={a.logo} size={48} className={cn(a.asleep && "opacity-50 grayscale")} />
                <div className={cn("flex min-w-0 flex-1 flex-col gap-0.5", a.asleep && "opacity-60")}>
                  <div className="flex min-w-0 items-center gap-2">
                    <h3 className="truncate text-sm font-bold">{a.name}</h3>
                    {a.isDefault && !a.asleep && <Pill tone="good">Default</Pill>}
                    {a.asleep && <Pill>Sleep mode</Pill>}
                  </div>
                  <Marquee onHover className="text-xs text-muted-foreground">{TONE_TEXT[a.tone].label}. {TONE_TEXT[a.tone].text}</Marquee>
                </div>
                <div className="flex shrink-0 items-center gap-4">
                  {loaded.available && !a.asleep && (
                    <TooltipProvider delayDuration={100}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="inline-flex">
                            <button type="button" onClick={() => openChat(a.id)} disabled={opened.includes(a.id)} aria-label={`Chat with ${a.name}`} className="grid size-9 place-items-center border border-transparent text-muted-foreground transition-colors hover:border-border hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-transparent disabled:hover:text-muted-foreground">
                              <MessagesSquare className="size-5" aria-hidden />
                            </button>
                          </span>
                        </TooltipTrigger>
                        <TooltipContent side="top">{opened.includes(a.id) ? `Your chat with ${a.name} is already open` : `Chat with ${a.name}`}</TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  )}
                  <Popover open={menu === a.id} onOpenChange={(o) => setMenu(o ? a.id : null)}>
                    <PopoverTrigger asChild>
                      <button type="button" aria-label={`Options for ${a.name}`} className="grid size-9 place-items-center border border-transparent text-muted-foreground transition-colors hover:border-border hover:text-foreground aria-expanded:border-border aria-expanded:text-foreground">
                        <Ellipsis className="size-5" aria-hidden />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent align="end" className="w-48 gap-0 rounded-none bg-card p-1 shadow-none ring-0 border border-border">
                      {[
                        { label: "Edit", run: () => setEditing({ agent: a }), show: true },
                        { label: "Make default", run: () => void makeDefault(a.id), show: !a.isDefault && !a.asleep && loaded.agents.length > 1 },
                        { label: "Delete", run: () => setDeleting(a), show: true, danger: true },
                      ]
                        .filter((o) => o.show)
                        .map((o) => (
                          <button key={o.label} type="button" onClick={() => { setMenu(null); o.run(); }} className={cn("flex h-10 w-full items-center px-3 text-left text-sm transition-colors hover:bg-secondary", o.danger && "text-destructive")}>
                            {o.label}
                          </button>
                        ))}
                    </PopoverContent>
                  </Popover>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>
      {loaded.canConnect && <ConnectionSection provider={loaded.provider} limit={loaded.limit} onChanged={changed} />}
      {loaded.agents.length > 0 && (loaded.available || full) && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          {loaded.provider ? "Chats use your own account, so there is no daily limit. " : loaded.available ? `${loaded.left} of ${loaded.limit} messages left today, shared between your CoTraders. ` : ""}
          {full && `You can have up to ${loaded.max} CoTraders. Delete one to make another.`}
        </p>
      )}
      {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">{error}</p>}

      <AgentDialogs agents={loaded.agents} editing={editing} deleting={deleting} onEditing={setEditing} onDeleting={setDeleting} onSaved={changed} onDeleted={changed} onError={setError} />
    </div>
  );
}

/** The dialogs for making, changing and deleting a CoTrader, shared by the Agents screen and a CoTrader's own chat screen. The caller says which is open and what to do afterwards. */
export function AgentDialogs({ agents, editing, deleting, onEditing, onDeleting, onSaved, onDeleted, onError }: { agents: Agent[]; editing: { agent: Agent | null } | null; deleting: Agent | null; onEditing: (e: { agent: Agent | null } | null) => void; onDeleting: (a: Agent | null) => void; onSaved: () => void; onDeleted: (a: Agent) => void; onError: (message: string) => void }) {
  const [removing, setRemoving] = useState(false);

  async function remove(a: Agent) {
    setRemoving(true);
    try {
      const res = await fetch(`/api/agent/${a.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("failed");
      onDeleting(null);
      onDeleted(a);
    } catch {
      onDeleting(null);
      onError("It couldn't be deleted. Try again.");
    } finally {
      setRemoving(false);
    }
  }

  return (
    <>
      <Modal open={editing !== null} onClose={() => onEditing(null)} title={editing?.agent ? "Edit your CoTrader™" : "Create a CoTrader™"} className="sm:max-w-xl">
        {editing && <AgentForm key={editing.agent?.id ?? "new"} agents={agents} agent={editing.agent} onDelete={(x) => { onEditing(null); onDeleting(x); }} onDone={onSaved} onCancel={() => onEditing(null)} />}
      </Modal>

      <Modal open={deleting !== null} onClose={() => !removing && onDeleting(null)} title="Delete this CoTrader?">
        {deleting && (
          <>
            <p className="text-sm leading-relaxed text-muted-foreground">
              <span className="font-bold text-foreground">{deleting.name}</span> will be removed with its picture, notes, way of speaking and the conversations you had with it. This cannot be undone, but you can create another any time. Your wallets are not touched.
            </p>
            <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
              <button type="button" onClick={() => onDeleting(null)} disabled={removing} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">
                Keep it
              </button>
              <button type="button" onClick={() => void remove(deleting)} disabled={removing} className="cut-btn cut-btn-danger inline-flex h-11 items-center gap-2 px-6 text-sm font-bold">
                {removing && <MarkLoader className="size-4" />} Delete {deleting.name}
              </button>
            </div>
          </>
        )}
      </Modal>
    </>
  );
}

/** The fields of one CoTrader, for making it or changing it. Changing one also offers to delete it, after asking. */
function AgentForm({ agents, agent, onDone, onCancel, onDelete }: { agents: Agent[]; agent: Agent | null; onDone: () => void; onCancel: () => void; onDelete: (agent: Agent) => void }) {
  const [draft, setDraft] = useState<AgentProfile>(() => (agent ? { name: agent.name, tone: agent.tone, personality: agent.personality, logo: agent.logo, asleep: agent.asleep, scope: agent.scope } : { ...DEFAULT_PROFILE, name: nextName(agents), logo: newSeed() }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scopeOpen, setScopeOpen] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  async function pick(f: File | undefined) {
    if (!f) return;
    setError(null);
    const url = await shrink(f);
    if (url) setDraft((d) => ({ ...d, logo: url }));
    else setError("That picture couldn't be used. Choose a PNG, JPEG or WebP image.");
  }

  async function send(method: "POST" | "PUT", andDefault = false) {
    if (nameTaken(agents, draft.name.trim() || DEFAULT_PROFILE.name, agent?.id)) {
      setError("A CoTrader with that name already exists. Choose another name.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(agent ? `/api/agent/${agent.id}` : "/api/agent", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(draft) });
      const j = (await res.json().catch(() => ({}))) as { error?: string; newDefault?: { name: string } | null };
      if (!res.ok) throw new Error(j.error ?? "That didn't work. Try again.");
      // The changes are saved first; then, if asked, it becomes the default.
      if (andDefault && agent) {
        const made = await fetch(`/api/agent/${agent.id}/default`, { method: "POST" });
        if (!made.ok) throw new Error("It was saved, but couldn't be made the default. Try again.");
      }
      // Putting the default to sleep hands the place to another: say which.
      if (j.newDefault) pushToast({ id: `new-default:${Date.now()}`, title: `${j.newDefault.name} is now your default CoTrader`, body: `${draft.name} is in sleep mode.`, tone: "good", kind: "info", silent: true });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That didn't work. Try again.");
      setBusy(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        void send(agent ? "PUT" : "POST");
      }}
    >
      <div className="flex items-center gap-4">
        <AgentLogo logo={draft.logo} size={72} />
        <div className="flex flex-col items-start gap-1.5">
          <span className="text-sm font-bold">Picture</span>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <button type="button" onClick={() => setDraft({ ...draft, logo: newSeed() })} className="cut-btn inline-flex h-9 items-center gap-2 px-4 text-sm font-bold">
              <Shuffle className="size-4" aria-hidden /> Randomize
            </button>
            <button type="button" onClick={() => file.current?.click()} className="text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground">
              Upload picture
            </button>
          </div>
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} aria-label="Picture file" />
        </div>
      </div>

      <label className="flex flex-col gap-2">
        <span className="text-sm font-bold">Name</span>
        <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} maxLength={MAX_NAME} placeholder={DEFAULT_PROFILE.name} className="h-11 rounded-none px-3 text-sm sm:max-w-xs" />
      </label>

      <div className="flex flex-col gap-2">
        <span id="tone-label" className="text-sm font-bold">How it speaks</span>
        <div role="radiogroup" aria-labelledby="tone-label" className="grid gap-2 sm:grid-cols-3">
          {TONES.map((t) => {
            const on = draft.tone === t;
            return (
              <button key={t} type="button" role="radio" aria-checked={on} onClick={() => setDraft({ ...draft, tone: t })} className={cn("flex flex-col gap-1 border px-3 py-3 text-left transition-colors", on ? "border-primary bg-primary/10" : "border-border bg-background/40 hover:border-primary/50")}>
                <span className={cn("text-sm font-bold", on && "text-primary")}>{TONE_TEXT[t].label}</span>
                <span className="text-xs leading-relaxed text-muted-foreground">{TONE_TEXT[t].text}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-1.5">
          <label htmlFor="agent-notes" className="text-sm font-bold">Notes (optional)</label>
          <Hint text="Anything about how you like to be spoken to. It changes its style only, never what it can do." className="inline-flex items-center no-underline">
            <Info className="size-3.5 text-muted-foreground" aria-label="More about notes" />
          </Hint>
        </div>
        <textarea
          id="agent-notes"
          value={draft.personality}
          onChange={(e) => setDraft({ ...draft, personality: e.target.value })}
          maxLength={MAX_PERSONALITY}
          rows={4}
          placeholder="For example: keep it short, skip the small talk, and tell me plainly when I'm overexposed."
          className="w-full resize-y rounded-none border border-input bg-background/40 px-3 py-2.5 text-sm leading-relaxed outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring"
        />
        <span className="self-end text-xs tabular-nums text-muted-foreground">{draft.personality.length} / {MAX_PERSONALITY}</span>
      </div>

      {agent && (
        <div className="zzz-row flex items-center justify-between gap-4 border border-border bg-background/40 px-3 py-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="flex items-center gap-2 text-sm font-bold">Sleep mode <Zzz on={draft.asleep} className="text-base" /></span>
            <span className="text-xs leading-relaxed text-muted-foreground">In sleep mode a CoTrader keeps everything but doesn&apos;t answer, and its chat button goes away. Turn it off any time.</span>
          </div>
          <Toggle on={draft.asleep} onChange={(asleep) => setDraft({ ...draft, asleep })} label="Sleep mode" />
        </div>
      )}

      <div className="border border-border bg-background/40">
        <button type="button" onClick={() => setScopeOpen((open) => !open)} aria-expanded={scopeOpen} aria-controls="agent-scope" className="no-press flex w-full items-center gap-3 px-3 py-3 text-left">
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-sm font-bold">Room to act</span>
            <span className="text-xs leading-relaxed text-muted-foreground">Choose what your CoTrader can do.</span>
          </span>
          <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-300", scopeOpen && "rotate-180")} aria-hidden />
        </button>
        <div id="agent-scope" className={cn("grid transition-[grid-template-rows,opacity] duration-300 ease-out", scopeOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")} inert={!scopeOpen}>
          <div className="overflow-hidden">
            <div className="flex flex-col gap-3 border-t border-border px-3 py-3">
              <p className="text-xs leading-relaxed text-muted-foreground">Every proposed action still needs your yes in a box before it happens. Trading on its own is off by default.</p>
              {(Object.keys(DEFAULT_SCOPE) as (keyof AgentScope)[]).map((key) => {
                const on = draft.scope[key];
                const labels: Record<keyof AgentScope, { title: string; note: string; risky?: boolean }> = {
                  manageRules: { title: "Change rules & alerts", note: "Add or edit the rules on a wallet." },
                  manageWatches: { title: "Add & remove wallets", note: "Start or stop watching a wallet." },
                  transfer: { title: "Transfer funds", note: "Move SOL or tokens to one or more wallets." },
                  trade: { title: "Trade when asked", note: "Buy or sell when you tell it to." },
                  autonomousTrade: { title: "Trade on its own", note: "Act on its own without a prompt. Off by default.", risky: true },
                };
                const l = labels[key];
                return (
                  <div key={key} className="flex items-center justify-between gap-4">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className={cn("flex items-center gap-2 text-sm font-bold", l.risky && on && "text-amber-500")}>{l.title}</span>
                      <span className="text-xs leading-relaxed text-muted-foreground">{l.note}</span>
                    </div>
                    <Toggle on={on} onChange={(v) => setDraft({ ...draft, scope: { ...draft.scope, [key]: v } })} label={l.title} />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">{error}</p>}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <button type="submit" disabled={busy} className="cut-btn cut-btn-solid inline-flex h-11 items-center justify-center gap-2 px-6 text-sm font-bold disabled:opacity-60">
          {busy && <MarkLoader className="size-4" />}
          {agent ? "Save" : "Create"}
        </button>
        <button type="button" onClick={onCancel} className="text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground">
          Cancel
        </button>
        {agent && !agent.isDefault && !agent.asleep && !draft.asleep && (
          <button type="button" onClick={() => void send("PUT", true)} disabled={busy} className="text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground disabled:opacity-60">
            Make default
          </button>
        )}
        {agent && (
          <button type="button" onClick={() => onDelete(agent)} className="ml-auto text-sm text-destructive underline underline-offset-4">
            Delete this CoTrader
          </button>
        )}
      </div>
    </form>
  );
}

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
};

/** Where the chat gets its answers: the shared free model, or the person's own account (OpenRouter in one click, or any provider with its key). Billing and plans stay with their provider. */
function ConnectionSection({ provider, limit, onChanged }: { provider: Loaded["provider"]; /** How many free messages a day the shared model gives. */ limit: number; onChanged: () => void }) {
  const [form, setForm] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Folds away like the rules on a wallet, and is closed to begin with. "Set up chat" up by the title opens it.
  const [open, setOpen] = useState(false);
  const [lit, setLit] = useState(false);

  // "Set up chat" up by the title: open the card, bring it into view and light it for a few seconds.
  useEffect(() => {
    let off: ReturnType<typeof setTimeout> | undefined;
    const show = () => {
      setOpen(true);
      setLit(true);
      setTimeout(() => document.getElementById("chat-connection-card")?.scrollIntoView({ block: "center", behavior: "smooth" }), 320);
      clearTimeout(off);
      off = setTimeout(() => setLit(false), 3600);
    };
    window.addEventListener(CONNECTION_EVENT, show);
    // Sent here from the chat ("Connect OpenRouter"): do the same, then drop the mark from the address so a reload does not do it again.
    let first: ReturnType<typeof setTimeout> | undefined;
    if (new URLSearchParams(window.location.search).get("setup") === "chat") {
      // The mark is dropped only when it is acted on, so an effect that is run twice in development still finds it the second time.
      first = setTimeout(() => {
        window.history.replaceState(null, "", window.location.pathname);
        show();
      }, 0);
    }
    return () => {
      clearTimeout(first);
      window.removeEventListener(CONNECTION_EVENT, show);
      clearTimeout(off);
    };
  }, []);

  async function connect() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/agent/provider/openrouter/start", { method: "POST" });
      const j = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !j.url) throw new Error(j.error ?? "It couldn't be started. Try again.");
      window.location.href = j.url;
    } catch (e) {
      setError(e instanceof Error ? e.message : "It couldn't be started. Try again.");
      setBusy(false);
    }
  }

  async function disconnect() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/agent/provider", { method: "DELETE" });
      if (!res.ok) throw new Error("failed");
      setLeaving(false);
      onChanged();
    } catch {
      setError("It couldn't be disconnected. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="chat-connection-card" aria-label="Chat connection" className={cn("flex flex-col border border-border bg-secondary transition-[box-shadow,border-color] duration-700", lit && "border-primary shadow-[0_0_0_3px_color-mix(in_srgb,var(--primary)_35%,transparent)]")}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="chat-connection" className="no-press flex w-full items-center gap-3 px-4 py-3 text-left">
        <Plug className="size-4 shrink-0 text-primary" strokeWidth={1.75} aria-hidden />
        <h2 className="text-base font-bold">Chat connection</h2>
        <Pill tone={provider ? "good" : "muted"} className="ml-1">{provider ? "Your own account" : "Shared free model"}</Pill>
        <ChevronDown className={cn("ml-auto size-4 shrink-0 text-muted-foreground transition-transform duration-300", open && "rotate-180")} aria-hidden />
      </button>
      <div id="chat-connection" className={cn("grid transition-[grid-template-rows,opacity] duration-300 ease-out", open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")} inert={!open}>
        <div className="overflow-hidden">
          <div className="border-t border-border">
      {provider ? (
        <SettingRow title="Your own account" text={`${hostOf(provider.baseUrl)}, model ${provider.model}. No daily limit. Your provider bills you, and you manage your plan and credits there.`}>
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => setForm(true)} className="text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground">
              Change
            </button>
            <button type="button" onClick={() => setLeaving(true)} className="cut-btn cut-btn-danger inline-flex h-10 items-center px-5 text-sm font-bold">
              Disconnect
            </button>
          </div>
        </SettingRow>
      ) : (
        <SettingRow title="Shared free model" text={`${limit} free messages a day, shared between your CoTraders. Connect your OpenRouter account to chat without that limit: your provider bills you, and you manage your plan and credits there.`}>
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <button type="button" onClick={() => void connect()} disabled={busy} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold disabled:opacity-60">
              {busy && <MarkLoader className="size-4" />} Connect OpenRouter
            </button>
            <button type="button" onClick={() => setForm(true)} className="text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground">
              Use another provider
            </button>
          </div>
        </SettingRow>
      )}
      {error && <p role="alert" className="mx-4 mb-4 border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">{error}</p>}
          </div>
        </div>
      </div>

      <Modal open={form} onClose={() => setForm(false)} title={provider ? "Change your account" : "Use another provider"} className="sm:max-w-md">
        {form && <ProviderForm provider={provider} onDone={() => { setForm(false); onChanged(); }} onCancel={() => setForm(false)} />}
      </Modal>

      <Modal open={leaving} onClose={() => !busy && setLeaving(false)} title="Disconnect your account?">
        <p className="text-sm leading-relaxed text-muted-foreground">Your key is deleted from here, and your chats go back to the shared free model with its daily limit. Nothing changes on your provider&apos;s side, and you can connect again any time.</p>
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button type="button" onClick={() => setLeaving(false)} disabled={busy} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">
            Keep it connected
          </button>
          <button type="button" onClick={() => void disconnect()} disabled={busy} className="cut-btn cut-btn-danger inline-flex h-11 items-center gap-2 px-6 text-sm font-bold">
            {busy && <MarkLoader className="size-4" />} Disconnect
          </button>
        </div>
      </Modal>
    </section>
  );
}

/** A provider's key, address and model, for any service that speaks the common chat format. The key is never shown again once saved. */
function ProviderForm({ provider, onDone, onCancel }: { provider: Loaded["provider"]; onDone: () => void; onCancel: () => void }) {
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState(provider?.baseUrl ?? OPENROUTER_URL);
  const [model, setModel] = useState(provider?.model ?? DEFAULT_MODEL);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/agent/provider", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ apiKey, baseUrl, model }) });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(j.error ?? "That didn't work. Try again.");
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That didn't work. Try again.");
      setBusy(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label className="flex flex-col gap-2">
        <span className="text-sm font-bold">Key</span>
        <Input type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={provider ? "Leave empty to keep the saved key" : "Paste your provider's key"} className="h-11 rounded-none px-3 text-sm" />
      </label>
      <label className="flex flex-col gap-2">
        <span className="text-sm font-bold">Provider address</span>
        <Input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={OPENROUTER_URL} className="h-11 rounded-none px-3 text-sm" />
        <span className="text-xs leading-relaxed text-muted-foreground">For the Nous Portal: https://inference-api.nousresearch.com/v1</span>
      </label>
      <label className="flex flex-col gap-2">
        <span className="text-sm font-bold">Model</span>
        <Input value={model} onChange={(e) => setModel(e.target.value)} placeholder={DEFAULT_MODEL} className="h-11 rounded-none px-3 text-sm" />
      </label>
      <p className="text-xs leading-relaxed text-muted-foreground">Your key is stored encrypted and used only to answer your own chats. Your provider bills you for them.</p>
      {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">{error}</p>}
      <div className="flex items-center gap-5">
        <button type="submit" disabled={busy} className="cut-btn cut-btn-solid inline-flex h-11 items-center justify-center gap-2 px-6 text-sm font-bold disabled:opacity-60">
          {busy && <MarkLoader className="size-4" />} Save
        </button>
        <button type="button" onClick={onCancel} className="text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground">
          Cancel
        </button>
      </div>
    </form>
  );
}
