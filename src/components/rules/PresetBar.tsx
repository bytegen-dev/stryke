"use client";

import { BookmarkPlus, Check, ChevronDown, ClipboardPaste, Share2, Trash2 } from "lucide-react";
import { useState } from "react";
import { Modal } from "@/components/kit/Modal";
import { setCustomPresets, useCustomPresets } from "@/components/rules/presetStore";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cleanName, exportPreset, freeName, importPreset, MAX_CUSTOM, MAX_NAME, type Preset, type PresetKind } from "@/lib/rules/presets.ts";
import { cn } from "@/lib/utils";

/** A square icon button with a tooltip (above the dialog it sits in), named for screen readers. The tooltip is on a wrapper so it also shows on a disabled button. */
function IconAction({ label, tip, Icon, onClick, disabled }: { label: string; tip: string; Icon: typeof Share2; onClick: () => void; disabled?: boolean }) {
  return (
    <TooltipProvider delayDuration={100}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex">
            <button type="button" aria-label={label} onClick={onClick} disabled={disabled} className="grid size-10 shrink-0 place-items-center border border-border text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground disabled:pointer-events-none disabled:opacity-40">
              <Icon className="size-4" aria-hidden />
            </button>
          </span>
        </TooltipTrigger>
        <TooltipContent side="bottom" className="z-[120]">
          {tip}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

/**
 * Presets for a form of rules: pick one of ours or one of your own to fill the form (nothing is saved until the form is), save what is in the form as a preset of your own,
 * and share one as text (export) or bring one in (import). `current` reads the form as it is now; `onApply` fills it.
 */
export function PresetBar<R>({ kind, storeKey, builtins, clean, current, onApply, className }: { kind: PresetKind; /** Where this kind's own presets are kept in the browser. */ storeKey: string; builtins: Preset<R>[]; clean: (rules: unknown) => R; current: () => R; onApply: (rules: R) => void; className?: string }) {
  const custom = useCustomPresets<R>(storeKey, clean);
  const [menu, setMenu] = useState(false);
  const [dialog, setDialog] = useState<"save" | "export" | "import" | null>(null);
  const [applied, setApplied] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const apply = (p: Preset<R>) => {
    onApply(p.rules);
    setApplied(p.name);
    setMenu(false);
  };
  const close = () => {
    setDialog(null);
    setError(null);
    setCopied(false);
  };
  const names = [...builtins, ...custom].map((p) => p.name);
  const add = (n: string, rules: R): Preset<R> => {
    const preset: Preset<R> = { id: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, name: freeName(n, names), rules };
    setCustomPresets(storeKey, [...custom, preset]);
    return preset;
  };
  const full = custom.length >= MAX_CUSTOM;
  const json = dialog === "export" ? exportPreset(kind, name || "My preset", current()) : "";

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <Popover open={menu} onOpenChange={setMenu}>
        <PopoverTrigger asChild>
          <button type="button" aria-haspopup="listbox" aria-expanded={menu} aria-label="Choose a preset" className="flex h-10 min-w-0 flex-1 items-center justify-between gap-2 border border-border bg-secondary px-3 text-sm font-bold transition-colors hover:border-primary/50 sm:max-w-64">
            <span className="truncate">{applied ?? "Choose a preset"}</span>
            <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", menu && "rotate-180")} aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-72 max-w-[calc(100vw-2rem)] gap-0 rounded-none border border-border bg-popover p-1 shadow-none ring-0">
          <p className="px-2.5 pt-1.5 pb-2 text-xs text-muted-foreground">Fills the form. Nothing changes until you save.</p>
          <div role="listbox" aria-label="Presets">
            {builtins.map((p) => (
              <button key={p.id} type="button" role="option" aria-selected={applied === p.name} onClick={() => apply(p)} className={cn("flex h-10 w-full items-center gap-2 px-2.5 text-left text-sm font-bold transition-colors hover:bg-secondary", applied === p.name && "bg-secondary")}>
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
                {applied === p.name && <Check className="size-4 text-primary" aria-hidden />}
              </button>
            ))}
            {custom.length > 0 && <p className="px-2.5 pt-2 pb-1 text-xs text-muted-foreground">Yours</p>}
            {custom.map((p) => (
              <div key={p.id} className={cn("flex items-center transition-colors hover:bg-secondary", applied === p.name && "bg-secondary")}>
                <button type="button" role="option" aria-selected={applied === p.name} onClick={() => apply(p)} className="flex h-10 min-w-0 flex-1 items-center gap-2 px-2.5 text-left text-sm font-bold">
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  {applied === p.name && <Check className="size-4 text-primary" aria-hidden />}
                </button>
                <button type="button" aria-label={`Delete ${p.name}`} onClick={() => setCustomPresets(storeKey, custom.filter((x) => x.id !== p.id))} className="grid size-10 shrink-0 place-items-center text-muted-foreground transition-colors hover:text-destructive">
                  <Trash2 className="size-4" aria-hidden />
                </button>
              </div>
            ))}
          </div>
        </PopoverContent>
      </Popover>
      <IconAction label="Save as preset" tip={full ? `You can keep up to ${MAX_CUSTOM} presets. Delete one first.` : "Save these rules as a preset of your own"} Icon={BookmarkPlus} disabled={full} onClick={() => { setName(""); setDialog("save"); }} />
      <IconAction label="Export" tip="Export these rules as text to share" Icon={Share2} onClick={() => { setName(applied ?? ""); setDialog("export"); }} />
      <IconAction label="Import" tip="Import a preset from text" Icon={ClipboardPaste} disabled={full} onClick={() => { setText(""); setDialog("import"); }} />

      <Modal open={dialog === "save"} onClose={close} title="Save as a preset">
        <p className="text-sm leading-relaxed text-muted-foreground">Keeps the rules as they are in the form now, in this browser, so you can use them again.</p>
        <label className="flex flex-col gap-1.5 text-sm font-bold">
          Name
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={MAX_NAME} placeholder="For example, Small bets" className="h-11 rounded-none" autoFocus />
        </label>
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button type="button" onClick={close} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">
            Cancel
          </button>
          <button
            type="button"
            disabled={!cleanName(name)}
            onClick={() => {
              const p = add(name, current());
              setApplied(p.name);
              close();
            }}
            className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold disabled:opacity-50"
          >
            Save preset
          </button>
        </div>
      </Modal>

      <Modal open={dialog === "export"} onClose={close} title="Export these rules">
        <p className="text-sm leading-relaxed text-muted-foreground">The rules in the form now, as text you can send to someone, or import yourself on another device.</p>
        <label className="flex flex-col gap-1.5 text-sm font-bold">
          Name
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={MAX_NAME} placeholder="My preset" className="h-11 rounded-none" />
        </label>
        <textarea readOnly value={json} aria-label="Preset text" rows={9} onFocus={(e) => e.currentTarget.select()} className="w-full resize-none border border-input bg-background/60 p-3 font-mono text-xs outline-none" />
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button
            type="button"
            onClick={() => {
              const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
              const a = document.createElement("a");
              a.href = url;
              a.download = `${(cleanName(name) || "preset").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "preset"}.json`;
              a.click();
              URL.revokeObjectURL(url);
            }}
            className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary"
          >
            Download
          </button>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(json).then(() => setCopied(true)).catch(() => {});
            }}
            className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold"
          >
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </Modal>

      <Modal open={dialog === "import"} onClose={close} title="Import a preset">
        <p className="text-sm leading-relaxed text-muted-foreground">Paste the text of a preset that was exported. It is added to your presets and fills the form; nothing changes until you save.</p>
        <textarea value={text} onChange={(e) => { setText(e.target.value); setError(null); }} aria-label="Preset text" rows={9} placeholder='{ "app": "stryke-cotrader", ... }' autoFocus className="w-full resize-none border border-input bg-background/60 p-3 font-mono text-xs outline-none placeholder:text-muted-foreground" />
        {error && <p className="text-sm font-bold text-destructive">{error}</p>}
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button type="button" onClick={close} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">
            Cancel
          </button>
          <button
            type="button"
            disabled={!text.trim()}
            onClick={() => {
              const r = importPreset(kind, text, clean);
              if (!r.ok) return setError(r.error);
              const p = add(r.name, r.rules);
              apply(p);
              close();
            }}
            className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold disabled:opacity-50"
          >
            Import preset
          </button>
        </div>
      </Modal>
    </div>
  );
}
