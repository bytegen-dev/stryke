"use client";

import { Check, Monitor, Moon, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useSettings } from "@/components/SettingsProvider";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ACCENTS, applySettings, resolveTheme, type ThemePref } from "@/lib/settings.ts";
import { wipeTheme } from "@/lib/themeWipe.ts";
import { cn } from "@/lib/utils";

const OPTIONS: { value: ThemePref; label: string; Icon: typeof Sun }[] = [
  { value: "light", label: "light", Icon: Sun },
  { value: "system", label: "system", Icon: Monitor },
  { value: "dark", label: "dark", Icon: Moon },
];

/** The chosen theme and the way to change it: the new look spreads out from the button that was pressed (see themeWipe). */
function useThemeChoice() {
  const { settings, set } = useSettings();

  // The wipe is skipped when the page would look the same afterwards.
  function pick(value: ThemePref, button: HTMLElement) {
    if (value === settings.theme) return;
    const root = document.documentElement;
    const systemLight = window.matchMedia("(prefers-color-scheme: light)").matches;
    const change = () => {
      flushSync(() => set({ theme: value }));
      applySettings({ ...settings, theme: value }, systemLight, root);
    };
    if (resolveTheme(value, systemLight) === root.dataset.theme) return change();
    wipeTheme(button, change, settings.reduceMotion);
  }

  return { settings, pick };
}

/** The same three choices behind one icon button, with the accent colors under them: for the sign-in screen, where there is no Settings to go to. */
export function ThemeMenu({ className }: { className?: string }) {
  const t = useTranslations("settings.themes");
  const ts = useTranslations("settings");
  const { set } = useSettings();
  const { settings, pick } = useThemeChoice();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const current = OPTIONS.find((o) => o.value === settings.theme) ?? OPTIONS[1];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button ref={trigger} type="button" aria-label={t("label")} className={cn("grid size-10 shrink-0 place-items-center border border-border text-muted-foreground transition-colors hover:text-foreground", className)}>
          <current.Icon className="size-4" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" side="top" className="w-60 p-1">
        {OPTIONS.map(({ value, label, Icon }) => (
          <button
            key={value}
            type="button"
            aria-pressed={settings.theme === value}
            onClick={() => {
              setOpen(false);
              if (trigger.current) pick(value, trigger.current);
            }}
            className={cn("flex h-9 w-full items-center gap-2 px-2 text-left text-sm font-bold transition-colors hover:bg-muted hover:text-primary", settings.theme === value && "text-primary")}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            {t(label)}
          </button>
        ))}
        <div role="radiogroup" aria-label={ts("accent")} className="grid grid-cols-7 gap-1 border-t border-border p-1 pt-2">
          {ACCENTS.map((a) => {
            const on = settings.accent === a.id;
            return (
              <button key={a.id} type="button" role="radio" aria-checked={on} aria-label={ts(`accents.${a.id}`)} title={ts(`accents.${a.id}`)} onClick={() => set({ accent: a.id })} className={cn("grid aspect-square place-items-center border transition-colors", on ? "border-foreground" : "border-transparent hover:border-primary/50")}>
                {/* Both of the accent's colors are drawn, and the theme decides which one shows. */}
                <span className="grid size-5 place-items-center text-black [[data-theme=light]_&]:hidden" style={{ backgroundColor: a.swatch }}>{on && <Check className="size-3.5" aria-hidden />}</span>
                <span className="hidden size-5 place-items-center text-white [[data-theme=light]_&]:grid" style={{ backgroundColor: a.light }}>{on && <Check className="size-3.5" aria-hidden />}</span>
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Light, System or Dark as one segmented control with a highlight that slides to the chosen option. */
export function ThemeSelector({ compact = false, className }: { compact?: boolean; className?: string }) {
  const t = useTranslations("settings.themes");
  const { settings, pick } = useThemeChoice();
  const index = OPTIONS.findIndex((o) => o.value === settings.theme);

  return (
    <div role="radiogroup" aria-label={t("label")} className={cn("relative grid grid-cols-3 border border-border", className)}>
      {/* The sliding highlight sits under the three buttons and moves a full third per step. */}
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 w-1/3 bg-primary transition-transform duration-300 ease-[cubic-bezier(0.34,1.3,0.5,1)]"
        style={{ transform: `translateX(${Math.max(index, 0) * 100}%)` }}
      />
      {OPTIONS.map(({ value, label, Icon }) => {
        const on = settings.theme === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={t(label)}
            onClick={(e) => pick(value, e.currentTarget)}
            className={cn("relative z-10 flex items-center justify-center gap-2 text-sm transition-colors duration-300", compact ? "h-8 px-3" : "h-10 px-3", on ? "font-bold text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            {!compact && <span className="hidden sm:inline">{t(label)}</span>}
          </button>
        );
      })}
    </div>
  );
}
