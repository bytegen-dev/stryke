"use client";

import { Bot, ChevronDown, Ellipsis, Info, MessagesSquare, Plug, Plus, Shuffle, Lock, Wallet } from "lucide-react";
import { useTranslations } from "next-intl";
import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import { AGENT_EVENT, AGENT_PROFILE_EVENT, CONNECTION_EVENT, useOpenChats } from "@/components/AgentChat";
import Link from "next/link";
import { AgentWalletDialog } from "@/components/AgentWalletDialog";
import { AgentLogo } from "@/components/AgentLogo";
import { CadetBanner } from "@/components/CadetBanner";
import { Hint } from "@/components/Hint";
import { Pill, Section, SettingRow, Toggle } from "@/components/kit/kit";
import { Modal } from "@/components/kit/Modal";
import { Rail } from "@/components/kit/Rail";
import { Marquee } from "@/components/kit/Marquee";
import { MarkLoader } from "@/components/MarkLoader";
import { ModelPicker, type Connection } from "@/components/ModelPicker";
import { AgentSkeleton } from "@/components/skeletons";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { OPEN_TEMPLATES, TEMPLATE_LOGO, TEMPLATES, templateLogo } from "@/lib/agent/templates.ts";
import { DEFAULT_MODEL, OPENROUTER_URL, RECOMMENDED_MODEL } from "@/lib/agent/provider.ts";
import { shrink } from "@/lib/shrinkImage.ts";
import { pushToast } from "@/lib/toasts.ts";
import { DEFAULT_PROFILE, MAX_NAME, MAX_PERSONALITY, nameTaken, newSeed, nextName, TONES, type Agent, type AgentProfile } from "@/lib/agent/profile.ts";
import { cn } from "@/lib/utils";

interface Loaded {
  wallets?: boolean;
  /** Whether the locked fan favorites are open to this person (the admin). */
  allFavorites?: boolean;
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
  const t = useTranslations("agents");
  const c = useTranslations("common");
  const tw = useTranslations("agentWallet");
  const opened = useOpenChats();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [editing, setEditing] = useState<{ agent: Agent | null } | null>(null);
  const [deleting, setDeleting] = useState<Agent | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [wallet, setWallet] = useState<Agent | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [version, setVersion] = useState(0);

  // Back from OpenRouter: say how it went, and clear the note from the address.
  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get("connect");
    if (result !== "connected" && result !== "failed") return;
    window.history.replaceState(null, "", window.location.pathname);
    pushToast(result === "connected" ? { id: `connect:${Date.now()}`, title: t("connected"), body: t("connectedBody"), tone: "good", kind: "info", silent: true } : { id: `connect:${Date.now()}`, title: t("notConnected"), body: t("notConnectedBody"), tone: "bad", kind: "info", silent: true });
  }, [t]);

  // A CoTrader made in the dialog that any screen can open shows up here too.
  useEffect(() => {
    const again = () => setVersion((v) => v + 1);
    window.addEventListener(AGENT_PROFILE_EVENT, again);
    return () => window.removeEventListener(AGENT_PROFILE_EVENT, again);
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
      .catch(() => alive && setError(t("loadFailed")));
    return () => {
      alive = false;
    };
  }, [version, t]);

  if (!loaded) return error ? <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">{error}</p> : <AgentSkeleton />;

  const full = loaded.agents.length >= loaded.max;
  async function makeDefault(id: string) {
    setError(null);
    try {
      const res = await fetch(`/api/agent/${id}/default`, { method: "POST" });
      if (!res.ok) throw new Error("failed");
      changed();
    } catch {
      setError(t("defaultFailed"));
    }
  }
  const changed = () => {
    setEditing(null);
    setVersion((v) => v + 1);
    window.dispatchEvent(new Event(AGENT_PROFILE_EVENT));
  };

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      {/* A new account with no CoTrader yet is shown what one is, with Cadet as the example, once. */}
      {/* Chat is off until there is a model behind it: said once, up by the title, with the way to fix it when there is one. Nothing is said before the person has a CoTrader to chat with. */}
      {!loaded.available && loaded.agents.length > 0 && (
        <div className="-mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <Hint text={loaded.canConnect ? t("chatOffConnect") : t("chatUnavailable")} className="inline-flex items-center gap-1.5 no-underline">
            <Info className="size-4 text-muted-foreground" aria-hidden />
            <span className="underline decoration-muted-foreground/50 decoration-dotted underline-offset-4">{t("chatOff")}</span>
          </Hint>
          {loaded.canConnect && (
            <button type="button" onClick={() => window.dispatchEvent(new Event(CONNECTION_EVENT))} className="font-bold text-primary underline-offset-4 hover:underline">
              {t("setUpChat")}
            </button>
          )}
        </div>
      )}
      <Section title={t("yours")} icon={Bot} action={loaded.agents.length > 0 && !full ? <button type="button" onClick={() => setEditing({ agent: null })} className="inline-flex h-8 items-center gap-1.5 text-sm font-bold text-primary underline-offset-4 hover:underline"><Plus className="size-4" aria-hidden /> {t("createAnother")}</button> : undefined}>
        {loaded.agents.length === 0 ? (
          <CadetBanner onAdded={changed} />
        ) : (
          <ul>
            {loaded.agents.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-border/60 px-4 py-4 last:border-b-0">
                <AgentLogo logo={a.logo} size={48} className={cn(a.asleep && "opacity-50 grayscale")} />
                <div className={cn("flex min-w-0 flex-1 flex-col gap-0.5", a.asleep && "opacity-60")}>
                  <div className="flex min-w-0 items-center gap-2">
                    <h3 className="truncate text-sm font-bold"><Link href={`/agents/${a.id}`} className="underline-offset-4 hover:text-primary hover:underline">{a.name}</Link></h3>
                    {a.isDefault && !a.asleep && <Pill tone="good">{t("default")}</Pill>}
                    {a.asleep && <Pill>{t("sleepMode")}</Pill>}
                  </div>
                  <Marquee onHover className="text-xs text-muted-foreground">{t("toneLine", { label: t(`tone.${a.tone}`), text: t(`toneText.${a.tone}`) })}</Marquee>
                </div>
                <div className="flex shrink-0 items-center gap-4">
                  {!a.asleep && (
                    <TooltipProvider delayDuration={100}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="inline-flex">
                            <button type="button" onClick={() => openChat(a.id)} disabled={opened.includes(a.id)} aria-label={t("chatWith", { name: a.name })} className="grid size-9 place-items-center border border-transparent text-muted-foreground transition-colors hover:border-border hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-transparent disabled:hover:text-muted-foreground">
                              <MessagesSquare className="size-5" aria-hidden />
                            </button>
                          </span>
                        </TooltipTrigger>
                        <TooltipContent side="top">{opened.includes(a.id) ? t("chatOpen", { name: a.name }) : t("chatWith", { name: a.name })}</TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  )}
                  <Popover open={menu === a.id} onOpenChange={(o) => setMenu(o ? a.id : null)}>
                    <PopoverTrigger asChild>
                      <button type="button" aria-label={t("optionsFor", { name: a.name })} className="grid size-9 place-items-center border border-transparent text-muted-foreground transition-colors hover:border-border hover:text-foreground aria-expanded:border-border aria-expanded:text-foreground">
                        <Ellipsis className="size-5" aria-hidden />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent align="end" className="w-48 gap-0 rounded-none bg-card p-1 shadow-none ring-0 border border-border">
                      {[
                        { label: tw("open", { name: a.name }), run: () => setWallet(a), show: true },
                        { label: c("edit"), run: () => setEditing({ agent: a }), show: true },
                        { label: t("makeDefault"), run: () => void makeDefault(a.id), show: !a.isDefault && !a.asleep && loaded.agents.length > 1 },
                        { label: c("delete"), run: () => setDeleting(a), show: true, danger: true },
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
          {loaded.provider ? t("ownNoLimit") : loaded.available ? t("leftToday", { left: loaded.left, limit: loaded.limit }) : ""}{" "}
          {full && t("full", { max: loaded.max })}
        </p>
      )}
      {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">{error}</p>}

      <AgentWalletDialog agent={wallet} onClose={() => setWallet(null)} />
      <AgentDialogs agents={loaded.agents} connection={{ own: loaded.provider !== null, openrouter: loaded.provider?.kind === "openrouter", wallets: loaded.wallets === true, allFavorites: loaded.allFavorites === true, model: loaded.provider?.model ?? DEFAULT_MODEL }} editing={editing} deleting={deleting} onEditing={setEditing} onDeleting={setDeleting} onSaved={changed} onDeleted={changed} onError={setError} />
    </div>
  );
}

/** The dialogs for making, changing and deleting a CoTrader, shared by the Agents screen and a CoTrader's own chat screen. The caller says which is open and what to do afterwards. */
export function AgentDialogs({ agents, connection, editing, deleting, onEditing, onDeleting, onSaved, onDeleted, onError }: { agents: Agent[]; /** How chats are answered for this account, so the model choice can say what it will do. */ connection: Connection; editing: { agent: Agent | null } | null; deleting: Agent | null; onEditing: (e: { agent: Agent | null } | null) => void; onDeleting: (a: Agent | null) => void; onSaved: () => void; onDeleted: (a: Agent) => void; onError: (message: string) => void }) {
  const t = useTranslations("agents");
  const [removing, setRemoving] = useState(false);
  const [foot, setFoot] = useState<HTMLDivElement | null>(null);
  // The question about a new CoTrader's wallet takes the form's place in the same dialog (never a second dialog on top); closing it goes back to the form.
  const [ask, setAsk] = useState<WalletQuestion | null>(null);
  const heading = ask ? t("walletTitle", { name: ask.name }) : editing?.agent ? t("editTitle") : t("createTitle");

  async function remove(a: Agent) {
    setRemoving(true);
    try {
      const res = await fetch(`/api/agent/${a.id}`, { method: "DELETE" });
      // A CoTrader whose wallet still holds money is kept, and the server says so.
      const why = res.ok ? null : ((await res.json().catch(() => ({}))) as { error?: string }).error;
      if (!res.ok) throw new Error(res.status === 409 && why ? why : t("deleteFailed"));
      onDeleting(null);
      onDeleted(a);
    } catch (e) {
      onDeleting(null);
      onError(e instanceof Error ? e.message : t("deleteFailed"));
    } finally {
      setRemoving(false);
    }
  }

  return (
    <>
      <Modal
        open={editing !== null}
        onClose={() => (ask ? setAsk(null) : onEditing(null))}
        title={heading}
        className="sm:max-w-xl"
        header={<p aria-hidden className="pr-8 font-heading text-2xl font-medium tracking-tight">{heading}</p>}
        footer={
          <>
            <div ref={setFoot} className={cn("w-full", ask && "hidden")} />
            {ask && (
              <div className="flex w-full flex-wrap items-center gap-x-5 gap-y-3 max-sm:flex-row-reverse">
                <button type="button" onClick={() => { setAsk(null); ask.go(true); }} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-5 text-sm font-bold">
                  <Wallet className="size-4" aria-hidden /> {t("walletCreate")}
                </button>
                <button type="button" onClick={() => { setAsk(null); ask.go(false); }} className="text-sm font-bold text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground">
                  {t("walletSkip")}
                </button>
              </div>
            )}
          </>
        }
      >
        {ask && <p className="text-sm leading-relaxed text-muted-foreground text-pretty">{t("walletText", { name: ask.name })}</p>}
        {/* The form stays where it is, out of sight, so nothing typed is lost. */}
        <div className={cn(ask && "hidden")}>
          {editing && <AgentForm foot={foot} onAsk={setAsk} key={editing.agent?.id ?? "new"} agents={agents} connection={connection} agent={editing.agent} onDelete={(x) => { onEditing(null); onDeleting(x); }} onDone={onSaved} onCancel={() => onEditing(null)} />}
        </div>
      </Modal>

      <Modal open={deleting !== null} onClose={() => !removing && onDeleting(null)} title={t("deleteTitle")}>
        {deleting && (
          <>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {t.rich("deleteText", { name: () => <span className="font-bold text-foreground">{deleting.name}</span> })}
            </p>
            <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
              <button type="button" onClick={() => onDeleting(null)} disabled={removing} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">
                {t("keepIt")}
              </button>
              <button type="button" onClick={() => void remove(deleting)} disabled={removing} className="cut-btn cut-btn-danger inline-flex h-11 items-center gap-2 px-6 text-sm font-bold">
                {removing && <MarkLoader className="size-4" />} {t("deleteNamed", { name: deleting.name })}
              </button>
            </div>
          </>
        )}
      </Modal>
    </>
  );
}

/** What the dialog asks before a CoTrader is made: whether it gets a wallet. */
interface WalletQuestion {
  name: string;
  go: (withWallet: boolean) => void;
}

/** The fields of one CoTrader, for making it or changing it. Changing one also offers to delete it, after asking. */
function AgentForm({ foot, onAsk, agents, connection, agent, onDone, onCancel, onDelete }: { /** The dialog's pinned foot, where the buttons are drawn. */ foot: HTMLElement | null; onAsk: (question: WalletQuestion) => void; agents: Agent[]; connection: Connection; agent: Agent | null; onDone: () => void; onCancel: () => void; onDelete: (agent: Agent) => void }) {
  const t = useTranslations("model");
  const ta = useTranslations("agents");
  const c = useTranslations("common");
  const [draft, setDraft] = useState<AgentProfile>(() => (agent ? { name: agent.name, tone: agent.tone, personality: agent.personality, logo: agent.logo, asleep: agent.asleep, model: agent.model } : { ...DEFAULT_PROFILE, name: nextName(agents), logo: newSeed() }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  /** A fan favorite's details are its own. */
  const fixed = TEMPLATE_LOGO.test(draft.logo);
  const blank = (): AgentProfile => ({ ...DEFAULT_PROFILE, name: nextName(agents), logo: newSeed() });

  async function pick(f: File | undefined) {
    if (!f) return;
    setError(null);
    const url = await shrink(f);
    if (url) setDraft((d) => ({ ...d, logo: url }));
    else setError(ta("pictureBad"));
  }


  async function send(method: "POST" | "PUT", andDefault = false, withWallet = false) {
    if (nameTaken(agents, draft.name.trim() || DEFAULT_PROFILE.name, agent?.id)) {
      setError(ta("nameTaken"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(agent ? `/api/agent/${agent.id}` : "/api/agent", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(draft) });
      const j = (await res.json().catch(() => ({}))) as { error?: string; agent?: Agent; newDefault?: { name: string } | null };
      if (!res.ok) throw new Error(j.error ?? ta("failed"));
      // The CoTrader is made first: if its wallet can't be, it is still there, and the wallet can be made from its page.
      if (withWallet && j.agent) {
        const made = await fetch(`/api/agent/${j.agent.id}/wallet`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "create" }) }).catch(() => null);
        if (!made?.ok) {
          const why = ((await made?.json().catch(() => ({}))) as { error?: string } | undefined)?.error;
          pushToast({ id: `wallet:${Date.now()}`, title: ta("walletFailed", { name: j.agent.name }), body: why ?? ta("failed"), tone: "bad", kind: "info", silent: true });
        }
      }
      // The changes are saved first; then, if asked, it becomes the default.
      if (andDefault && agent) {
        const made = await fetch(`/api/agent/${agent.id}/default`, { method: "POST" });
        if (!made.ok) throw new Error(ta("savedNotDefault"));
      }
      // Putting the default to sleep hands the place to another: say which.
      if (j.newDefault) pushToast({ id: `new-default:${Date.now()}`, title: ta("newDefault", { name: j.newDefault.name }), body: ta("nowAsleep", { name: draft.name }), tone: "good", kind: "info", silent: true });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : ta("failed"));
      setBusy(false);
    }
  }

  return (
    <form
      id="agent-form"
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!agent && connection.wallets && !nameTaken(agents, draft.name.trim() || DEFAULT_PROFILE.name)) onAsk({ name: draft.name.trim() || DEFAULT_PROFILE.name, go: (withWallet) => void send("POST", false, withWallet) });
        else void send(agent ? "PUT" : "POST");
      }}
    >
      {!agent && (
        <div className="flex min-w-0 flex-col gap-2">
          <span id="template-label" className="text-sm font-bold">{ta("templatesTitle")}</span>
          <Rail previous={ta("earlier")} next={ta("later")} className="cut-card py-2 [--cut:14px]">
            <div role="radiogroup" aria-labelledby="template-label" className="flex gap-2">
            {TEMPLATES.map((x, i) => {
              const on = draft.logo === templateLogo(x.id);
              const locked = i >= OPEN_TEMPLATES && !connection.allFavorites;
              const added = !locked && (agents.some((a) => a.logo === templateLogo(x.id)) || nameTaken(agents, x.name));
              const lift = "absolute inset-0 size-full object-cover transition-[scale] duration-300 group-enabled:group-hover:scale-105 motion-reduce:transition-none";
              return (
                <button key={x.id} type="button" role="radio" aria-checked={on} disabled={locked || added} onClick={() => setDraft(on ? blank() : { ...draft, name: x.name, tone: x.tone, personality: x.personality, logo: templateLogo(x.id) })} className={cn("marquee-group group flex w-28 shrink-0 snap-start flex-col p-px text-left transition-colors [--c:14px] [clip-path:polygon(var(--c)_0,100%_0,100%_calc(100%-var(--c)),calc(100%-var(--c))_100%,0_100%,0_var(--c))] disabled:cursor-not-allowed", on ? "bg-primary p-0.5" : "bg-border focus-visible:bg-primary enabled:hover:bg-primary/60")}>
                  {/* The card's edge is its own colour showing round the picture, both cut alike. The picture fills it; the words stand on its foot, over a blur that grows towards the edge. */}
                  <span className={cn(!locked && !added && "summon-gloss", "relative block aspect-[3/4] w-full overflow-hidden bg-card text-white [--in:calc(var(--c)-0.6px)] [clip-path:polygon(var(--in)_0,100%_0,100%_calc(100%-var(--in)),calc(100%-var(--in))_100%,0_100%,0_var(--in))]")}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- a small picture of our own, already cut to size */}
                    <img src={`/cotraders/${x.id}.jpg`} alt="" loading="lazy" className={cn("absolute inset-0 size-full object-cover transition-[scale] duration-300 group-enabled:group-hover:scale-105 motion-reduce:transition-none", locked && "scale-110 blur-[3px] grayscale", added && "opacity-50")} />
                    {/* The blur is a blurred copy of the picture, faded in towards the foot, not a backdrop filter: iOS paints those over the words however they are layered. */}
                    {([["blur-[1px]", "[mask-image:linear-gradient(to_bottom,transparent_50%,black_75%)]"], ["blur-[3px]", "[mask-image:linear-gradient(to_bottom,transparent_66%,black_85%)]"], ["blur-[8px]", "[mask-image:linear-gradient(to_bottom,transparent_80%,black_92%)]"]] as const).map(([blur, mask]) => (
                      // eslint-disable-next-line @next/next/no-img-element -- the same small picture, blurred
                      <img key={blur} src={`/cotraders/${x.id}.jpg`} alt="" aria-hidden loading="lazy" className={cn(lift, blur, mask, locked && "scale-110 grayscale", added && "opacity-50")} />
                    ))}
                    <span aria-hidden className="absolute inset-x-0 bottom-0 z-[1] h-3/5 bg-linear-to-t from-black/85 via-black/50 to-transparent" />
                    {locked && (
                      <span className="absolute inset-x-0 top-0 bottom-1/3 grid place-items-center">
                        <Lock className="size-5 drop-shadow-md" aria-label={ta("locked")} />
                      </span>
                    )}
                    <span className={cn("absolute inset-x-0 bottom-0 z-10 flex flex-col gap-0.5 px-2 pt-1 pb-2.5", (locked || added) && "opacity-70")}>
                      <span className={cn("truncate font-heading text-xs font-bold", on && "text-primary")}>{x.name}</span>
                      <Marquee onHover className="text-[11px] leading-snug text-white/75">{added ? ta("added") : ta(`templates.${x.id}`)}</Marquee>
                    </span>
                  </span>
                </button>
              );
            })}
            </div>
          </Rail>
        </div>
      )}

      <div className="flex items-center gap-4">
        <span className="relative shrink-0">
          <AgentLogo logo={draft.logo} size={72} />
          <span aria-hidden className="pointer-events-none absolute inset-0">
            <span className="corners corners-on block size-full" />
          </span>
        </span>
        <div className="flex flex-col items-start gap-1.5">
          <span className="text-sm font-bold">{ta("picture")}</span>
          {fixed && <span className="text-xs leading-relaxed text-muted-foreground text-pretty">{ta("fixed")}</span>}
          {/* The same two choices, worded and drawn the same, as the profile's picture. */}
          <div className={cn("flex-wrap items-center gap-x-5 gap-y-1 text-sm", fixed ? "hidden" : "flex")}>
            <button type="button" onClick={() => setDraft({ ...draft, logo: newSeed() })} className="inline-flex items-center gap-1.5 font-bold text-primary underline-offset-4 hover:underline">
              <Shuffle className="size-3.5" aria-hidden /> {ta("newPicture")}
            </button>
            <button type="button" onClick={() => file.current?.click()} className="text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground">
              {ta("upload")}
            </button>
          </div>
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} aria-label={ta("pictureFile")} />
        </div>
      </div>

      <label className="flex flex-col gap-2">
        <span className="text-sm font-bold">{ta("name")}</span>
        <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} disabled={fixed} maxLength={MAX_NAME} placeholder={DEFAULT_PROFILE.name} className="h-11 rounded-none px-3 text-sm sm:max-w-xs" />
      </label>

      <div className="flex flex-col gap-2">
        <span id="tone-label" className="text-sm font-bold">{ta("howItSpeaks")}</span>
        <div role="radiogroup" aria-labelledby="tone-label" className="grid gap-2 sm:grid-cols-3">
          {TONES.map((t) => {
            const on = draft.tone === t;
            return (
              <button key={t} type="button" role="radio" aria-checked={on} disabled={fixed} onClick={() => setDraft({ ...draft, tone: t })} className={cn("flex flex-col gap-1 border px-3 py-3 text-left transition-colors disabled:opacity-50", on ? "border-primary bg-primary/10" : "border-border bg-background/40 enabled:hover:border-primary/50")}>
                <span className={cn("text-sm font-bold", on && "text-primary")}>{ta(`tone.${t}`)}</span>
                <span className="text-xs leading-relaxed text-muted-foreground">{ta(`toneText.${t}`)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="agent-model" className="text-sm font-bold">{t("label")}</label>
        <ModelPicker id="agent-model" value={draft.model} onChange={(model) => setDraft({ ...draft, model })} connection={connection} />
        <span className="text-pretty text-xs leading-relaxed text-muted-foreground">
          {connection.own ? t("helperOwn") : t("helperShared")}
        </span>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-1.5">
          <label htmlFor="agent-notes" className="text-sm font-bold">{ta("notes")}</label>
          <Hint text={ta("notesHint")} className="inline-flex items-center no-underline">
            <Info className="size-3.5 text-muted-foreground" aria-label={ta("notesMore")} />
          </Hint>
        </div>
        <textarea
          id="agent-notes"
          disabled={fixed}
          value={draft.personality}
          onChange={(e) => setDraft({ ...draft, personality: e.target.value })}
          maxLength={MAX_PERSONALITY}
          rows={4}
          placeholder={ta("notesPlaceholder")}
          className="w-full resize-y rounded-none border border-input bg-background/40 px-3 py-2.5 text-sm leading-relaxed outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring disabled:opacity-50"
        />
        <span className="self-end text-xs tabular-nums text-muted-foreground">{draft.personality.length} / {MAX_PERSONALITY}</span>
      </div>

      {agent && (
        <div className="flex items-center justify-between gap-4 border border-border bg-background/40 px-3 py-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="flex items-center gap-2 text-sm font-bold">{ta("sleepMode")}</span>
            <span className="text-xs leading-relaxed text-muted-foreground">{ta("sleepText")}</span>
          </div>
          <Toggle on={draft.asleep} onChange={(asleep) => setDraft({ ...draft, asleep })} label={ta("sleepMode")} />
        </div>
      )}

      {foot &&
        createPortal(
          <div className="flex w-full flex-col gap-3">
            {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">{error}</p>}

            <div className="flex flex-wrap items-center gap-x-5 gap-y-3 max-sm:flex-row-reverse">
              <button type="submit" form="agent-form" disabled={busy} className="cut-btn cut-btn-solid inline-flex h-11 items-center justify-center gap-2 px-6 text-sm font-bold disabled:opacity-60">
                {busy && <MarkLoader className="size-4" />}
                {agent ? c("save") : ta("createShort")}
              </button>
              <button type="button" onClick={onCancel} className="text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground">
                {c("cancel")}
              </button>
              {agent && !agent.isDefault && !agent.asleep && !draft.asleep && (
                <button type="button" onClick={() => void send("PUT", true)} disabled={busy} className="text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground disabled:opacity-60">
                  {ta("makeDefault")}
                </button>
              )}
              {agent && (
                <button type="button" onClick={() => onDelete(agent)} className="ml-auto text-sm text-destructive underline underline-offset-4">
                  {ta("deleteThis")}
                </button>
              )}
            </div>
          </div>,
          foot,
        )}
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
  const t = useTranslations("agents");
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
      if (!res.ok || !j.url) throw new Error(j.error ?? t("startFailed"));
      window.location.href = j.url;
    } catch (e) {
      setError(e instanceof Error ? e.message : t("startFailed"));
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
      setError(t("disconnectFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="chat-connection-card" aria-label={t("connection")} className={cn("flex flex-col border border-border bg-secondary transition-[box-shadow,border-color] duration-700", lit && "border-primary shadow-[0_0_0_3px_color-mix(in_srgb,var(--primary)_35%,transparent)]")}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="chat-connection" className="no-press flex w-full items-center gap-3 px-4 py-3 text-left">
        <Plug className="size-4 shrink-0 text-primary" strokeWidth={1.75} aria-hidden />
        <h2 className="text-base font-bold">{t("connection")}</h2>
        <Pill tone={provider ? "good" : "muted"} className="ml-1">{provider ? t("ownAccount") : t("sharedModel")}</Pill>
        <ChevronDown className={cn("ml-auto size-4 shrink-0 text-muted-foreground transition-transform duration-300", open && "rotate-180")} aria-hidden />
      </button>
      <div id="chat-connection" className={cn("grid transition-[grid-template-rows,opacity] duration-300 ease-out", open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")} inert={!open}>
        <div className="overflow-hidden">
          <div className="border-t border-border">
      {provider ? (
        <SettingRow title={t("ownAccount")} text={t("ownText", { host: hostOf(provider.baseUrl), model: provider.model })}>
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => setForm(true)} className="text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground">
              {t("change")}
            </button>
            <button type="button" onClick={() => setLeaving(true)} className="cut-btn cut-btn-danger inline-flex h-10 items-center px-5 text-sm font-bold">
              {t("disconnect")}
            </button>
          </div>
        </SettingRow>
      ) : (
        <SettingRow title={t("sharedModel")} text={t("sharedText", { limit })}>
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <button type="button" onClick={() => void connect()} disabled={busy} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold disabled:opacity-60">
              {busy && <MarkLoader className="size-4" />} {t("connectOpenRouter")}
            </button>
            <button type="button" onClick={() => setForm(true)} className="text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground">
              {t("otherProvider")}
            </button>
          </div>
        </SettingRow>
      )}
      {error && <p role="alert" className="mx-4 mb-4 border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">{error}</p>}
          </div>
        </div>
      </div>

      <Modal open={form} onClose={() => setForm(false)} title={provider ? t("changeAccount") : t("otherProvider")} className="sm:max-w-md">
        {form && <ProviderForm provider={provider} onDone={() => { setForm(false); onChanged(); }} onCancel={() => setForm(false)} />}
      </Modal>

      <Modal open={leaving} onClose={() => !busy && setLeaving(false)} title={t("disconnectTitle")}>
        <p className="text-sm leading-relaxed text-muted-foreground">{t("disconnectText")}</p>
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button type="button" onClick={() => setLeaving(false)} disabled={busy} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">
            {t("keepConnected")}
          </button>
          <button type="button" onClick={() => void disconnect()} disabled={busy} className="cut-btn cut-btn-danger inline-flex h-11 items-center gap-2 px-6 text-sm font-bold">
            {busy && <MarkLoader className="size-4" />} {t("disconnect")}
          </button>
        </div>
      </Modal>
    </section>
  );
}

/** A provider's key, address and model, for any service that speaks the common chat format. The key is never shown again once saved. */
function ProviderForm({ provider, onDone, onCancel }: { provider: Loaded["provider"]; onDone: () => void; onCancel: () => void }) {
  const t = useTranslations("agents");
  const c = useTranslations("common");
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState(provider?.baseUrl ?? OPENROUTER_URL);
  const [model, setModel] = useState(provider?.model ?? RECOMMENDED_MODEL);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/agent/provider", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ apiKey, baseUrl, model }) });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(j.error ?? t("failed"));
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("failed"));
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
        <span className="text-sm font-bold">{t("key")}</span>
        <Input type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={provider ? t("keyKeep") : t("keyPaste")} className="h-11 rounded-none px-3 text-sm" />
      </label>
      <label className="flex flex-col gap-2">
        <span className="text-sm font-bold">{t("address")}</span>
        <Input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={OPENROUTER_URL} className="h-11 rounded-none px-3 text-sm" />
        <span className="text-xs leading-relaxed text-muted-foreground">{t("nous", { url: "https://inference-api.nousresearch.com/v1" })}</span>
      </label>
      <label className="flex flex-col gap-2">
        <span className="text-sm font-bold">{t("model")}</span>
        <Input value={model} onChange={(e) => setModel(e.target.value)} placeholder={RECOMMENDED_MODEL} className="h-11 rounded-none px-3 text-sm" />
      </label>
      <p className="text-xs leading-relaxed text-muted-foreground">{t("keyStored")}</p>
      {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">{error}</p>}
      <div className="flex items-center gap-5">
        <button type="submit" disabled={busy} className="cut-btn cut-btn-solid inline-flex h-11 items-center justify-center gap-2 px-6 text-sm font-bold disabled:opacity-60">
          {busy && <MarkLoader className="size-4" />} {c("save")}
        </button>
        <button type="button" onClick={onCancel} className="text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground">
          {c("cancel")}
        </button>
      </div>
    </form>
  );
}
