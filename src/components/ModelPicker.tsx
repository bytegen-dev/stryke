"use client";

import { Check, ChevronDown, Plus, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cleanModel, isFreeModel, needsOpenRouter, SUGGESTED_MODELS, suggestedModel } from "@/lib/agent/models.ts";
import { cn } from "@/lib/utils";

/** How chats are answered for this account: on its own connected account (any model) or on the shared connection (free models only), and the model the connection uses. */
export interface Connection {
  own: boolean;
  /** That account is at OpenRouter, which Claude's larger models ask for. */
  openrouter: boolean;
  /** CoTraders can be given wallets of their own here. */
  wallets: boolean;
  /** Whether the locked fan favorites are open to this person (the admin). */
  allFavorites?: boolean;
  model: string;
}

interface Option {
  /** "" is the account's own choice. */
  id: string;
  title: string;
  note: string;
  /** Why it cannot be picked, when it cannot. */
  locked?: string;
  added?: boolean;
}

type T = ReturnType<typeof useTranslations<"model">>;

function options(query: string, connection: Connection, t: T): Option[] {
  const q = query.trim().toLowerCase();
  const locked = (id: string) => (needsOpenRouter(id) && !connection.openrouter ? t("needsOpenRouter") : !connection.own && !isFreeModel(id) ? t("needsOwn") : undefined);
  const fallback: Option = { id: "", title: t("accountDefault"), note: connection.own ? t("usesModel", { model: connection.model }) : t("usesShared") };
  const out: Option[] = [];
  if (!q || fallback.title.toLowerCase().includes(q)) out.push(fallback);
  for (const m of SUGGESTED_MODELS) if (!q || m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q)) out.push({ id: m.id, title: m.name, note: t(m.key as Parameters<T>[0]), locked: locked(m.id) });
  // Anything else the provider knows is typed in.
  const typed = cleanModel(query);
  if (typed && !suggestedModel(typed)) out.push({ id: typed, title: typed, note: t("useId"), locked: locked(typed), added: true });
  return out;
}

/** Choosing the model a CoTrader answers with: a searchable list of suggestions, the account's default, and a way to type any other model id. Never the browser's own dropdown. */
export function ModelPicker({ value, onChange, connection, id }: { value: string; onChange: (model: string) => void; connection: Connection; id?: string }) {
  const t = useTranslations("model");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const items = useMemo(() => options(query, connection, t), [query, connection, t]);
  const at = Math.min(active, Math.max(0, items.length - 1));
  const chosen = suggestedModel(value);

  const pick = (o: Option | undefined) => {
    if (!o || o.locked) return;
    onChange(o.id);
    setOpen(false);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setQuery("");
          setActive(0);
        }
      }}
    >
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          className="flex h-11 w-full items-center justify-between gap-2 border border-input bg-transparent px-3 text-sm outline-none transition-colors hover:border-primary focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate font-bold">{value ? (chosen?.name ?? value) : t("accountDefault")}</span>
            {value && chosen && <span className="hidden truncate text-muted-foreground sm:inline">{value}</span>}
          </span>
          <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", open && "rotate-180")} aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(26rem,calc(100vw-2rem))] gap-0 rounded-none border border-border bg-popover p-0 ring-0">
        <div className="flex items-center gap-2 border-b border-border px-3">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive(Math.min(at + 1, items.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive(Math.max(at - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                pick(items[at]);
              }
            }}
            placeholder={t("searchPlaceholder")}
            aria-label={t("searchLabel")}
            role="combobox"
            aria-expanded
            aria-controls="model-options"
            autoComplete="off"
            spellCheck={false}
            className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>
        <ul id="model-options" role="listbox" className="max-h-72 overflow-y-auto py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {items.length === 0 && <li className="px-3 py-3 text-sm text-muted-foreground">{t("noMatch")}</li>}
          {items.map((o, i) => (
            <li
              key={o.id || "default"}
              role="option"
              aria-selected={o.id === value}
              aria-disabled={Boolean(o.locked)}
              ref={(el) => {
                if (el && i === at) el.scrollIntoView({ block: "nearest" });
              }}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(o)}
              className={cn("flex items-start gap-2 px-3 py-2 text-sm", o.locked ? "cursor-not-allowed opacity-50" : "cursor-pointer", i === at && !o.locked && "bg-secondary")}
            >
              <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center" aria-hidden>
                {o.id === value ? <Check className="size-4 text-primary" /> : o.added ? <Plus className="size-4 text-muted-foreground" /> : null}
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className={cn("truncate", o.id === value && "font-bold")}>{o.title}</span>
                <span className="text-pretty text-xs leading-relaxed text-muted-foreground">{o.locked ?? o.note}</span>
              </span>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
