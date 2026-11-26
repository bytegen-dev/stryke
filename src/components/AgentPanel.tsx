"use client";

import { Bot, Info, MessagesSquare, Shuffle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AGENT_EVENT, AGENT_PROFILE_EVENT } from "@/components/AgentChat";
import { AgentLogo, newSeed } from "@/components/AgentLogo";
import { Hint } from "@/components/Hint";
import { Section, SettingRow } from "@/components/kit/kit";
import { MarkLoader } from "@/components/MarkLoader";
import { AgentSkeleton } from "@/components/skeletons";
import { Input } from "@/components/ui/input";
import { DEFAULT_PROFILE, MAX_LOGO, MAX_NAME, MAX_PERSONALITY, TONES, type AgentProfile, type Tone } from "@/lib/agent/profile.ts";
import { cn } from "@/lib/utils";

const TONE_TEXT: Record<Tone, { label: string; text: string }> = {
  calm: { label: "Calm", text: "Steady, especially when a position is down." },
  direct: { label: "Direct", text: "Short, with the answer first." },
  encouraging: { label: "Encouraging", text: "Warm, but never hides a loss." },
};

interface Loaded {
  profile: AgentProfile;
  left: number;
  limit: number;
  available: boolean;
  /** True once the person has created their CoTrader. */
  registered: boolean;
}

const SIZE = 128;

/** A picture the person chose, cut to a centred square and shrunk to 128 pixels, as a data URL small enough to keep. Null when it cannot be read as an image. */
async function shrink(file: File): Promise<string | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = SIZE;
    canvas.height = SIZE;
    canvas.getContext("2d")?.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
    bitmap.close();
    for (const type of ["image/webp", "image/png"]) {
      const url = canvas.toDataURL(type, 0.85);
      if (url.startsWith(`data:${type}`) && url.length <= MAX_LOGO) return url;
    }
  } catch {
    /* not an image */
  }
  return null;
}

/** The Agent screen: what the CoTrader is called, how it speaks, and a way into the chat. What it may do is fixed, so this only sets its picture, name and manner. */
export function AgentPanel() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [draft, setDraft] = useState<AgentProfile>(DEFAULT_PROFILE);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/agent", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<Loaded>) : Promise.reject(new Error("failed"))))
      .then((j) => {
        if (!alive) return;
        setLoaded(j);
        setDraft(j.profile);
      })
      .catch(() => alive && setError("Your CoTrader couldn't be loaded. Refresh to try again."));
    return () => {
      alive = false;
    };
  }, []);

  if (!loaded) return error ? <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">{error}</p> : <AgentSkeleton />;

  const changed = !loaded.registered || draft.name.trim() !== loaded.profile.name || draft.tone !== loaded.profile.tone || draft.personality.trim() !== loaded.profile.personality || draft.logo !== loaded.profile.logo;

  async function pick(f: File | undefined) {
    if (!f) return;
    setError(null);
    const url = await shrink(f);
    if (url) setDraft((d) => ({ ...d, logo: url }));
    else setError("That picture couldn't be used. Choose a PNG, JPEG or WebP image.");
  }

  async function save() {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const res = await fetch("/api/agent", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(draft) });
      const j = (await res.json().catch(() => ({}))) as { profile?: AgentProfile; error?: string };
      if (!res.ok || !j.profile) throw new Error(j.error ?? "It couldn't be saved. Try again.");
      setLoaded((l) => (l ? { ...l, profile: j.profile!, registered: true } : l));
      setDraft(j.profile);
      setSaved(true);
      window.dispatchEvent(new Event(AGENT_PROFILE_EVENT));
    } catch (e) {
      setError(e instanceof Error ? e.message : "It couldn't be saved. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <Section title={loaded.registered ? "Your CoTrader" : "Create your CoTrader"} icon={Bot}>
        <div className="flex flex-col gap-5 px-4 py-5">
          <div className="flex items-center gap-4">
            <AgentLogo logo={draft.logo} size={72} />
            <div className="flex flex-col items-start gap-1.5">
              <span className="text-sm font-bold">Picture</span>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <button type="button" onClick={() => setDraft({ ...draft, logo: newSeed() })} className="cut-btn inline-flex h-9 items-center gap-2 px-4 text-sm font-bold">
                  <Shuffle className="size-4" aria-hidden /> Randomize
                </button>
                <button type="button" onClick={() => file.current?.click()} className="text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground">
                  Use your own picture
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

          {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">{error}</p>}
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => void save()} disabled={!changed || saving} className="cut-btn cut-btn-solid inline-flex h-11 items-center justify-center gap-2 px-6 text-sm font-bold disabled:opacity-60">
              {saving && <MarkLoader className="size-4" />}
              {loaded.registered ? "Save" : "Create your CoTrader"}
            </button>
            {saved && !changed && <span role="status" className="text-sm text-primary">Saved</span>}
          </div>
        </div>
      </Section>

      {loaded.registered && (
        <Section title="Chat" icon={MessagesSquare}>
          <SettingRow title={`Chat with ${loaded.profile.name}`} text={loaded.available ? `Ask about your wallets, positions, trades and alerts. ${loaded.left} of ${loaded.limit} messages left today.` : "Chat isn't available right now."}>
            {loaded.available && (
              <button type="button" onClick={() => window.dispatchEvent(new Event(AGENT_EVENT))} className="cut-btn cut-btn-solid inline-flex h-11 items-center justify-center px-6 text-sm font-bold">
                Open chat
              </button>
            )}
          </SettingRow>
        </Section>
      )}
    </div>
  );
}
