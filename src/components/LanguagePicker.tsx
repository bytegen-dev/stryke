"use client";

import { Check, ChevronDown } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { LOCALES, rememberLocale, type Locale } from "@/i18n/locales.ts";
import { cn } from "@/lib/utils";

/** Choosing the language of the app: a button naming the current one, opening the short list, each language in its own words. Never the browser's own dropdown. */
export function LanguagePicker({ className }: { className?: string }) {
  const locale = useLocale() as Locale;
  const t = useTranslations("settings");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const current = LOCALES.find((l) => l.code === locale) ?? LOCALES[0];

  function choose(code: Locale) {
    setOpen(false);
    if (code === locale) return;
    rememberLocale(code);
    // The page is drawn again on the server, in the new language, with everything on it as it was.
    router.refresh();
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-haspopup="listbox" aria-expanded={open} aria-label={t("language")} className={cn("flex h-10 w-full items-center justify-between gap-2 border border-input bg-transparent px-3 text-sm outline-none transition-colors hover:border-primary focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50", className)}>
          <span className="truncate font-bold">{current.name}</span>
          <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", open && "rotate-180")} aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(16rem,calc(100vw-2rem))] gap-0 rounded-none border border-border bg-popover p-1 ring-0">
        <ul role="listbox" aria-label={t("language")} className="flex flex-col">
          {LOCALES.map((l) => (
            <li key={l.code} role="presentation">
              <button type="button" role="option" aria-selected={l.code === locale} lang={l.code} onClick={() => choose(l.code)} className={cn("flex h-10 w-full items-center gap-2 px-3 text-left text-sm transition-colors hover:bg-muted", l.code === locale && "font-bold text-primary")}>
                <span className="min-w-0 flex-1 truncate">{l.name}</span>
                {l.code === locale && <Check className="size-4 shrink-0" aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
