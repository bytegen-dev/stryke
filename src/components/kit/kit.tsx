import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type Tone = "good" | "bad" | "warn" | "muted";

const TONE: Record<Tone, string> = {
  good: "border-primary/40 bg-primary/10 text-primary",
  bad: "border-destructive/40 bg-destructive/10 text-destructive",
  warn: "border-amber-500/40 bg-amber-500/10 text-amber-500",
  muted: "border-border bg-background/60 text-muted-foreground",
};

/** A short status or number in a small box. */
export function Pill({ tone = "muted", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center gap-1 border px-2 py-0.5 text-xs font-bold tabular-nums", TONE[tone], className)}>{children}</span>;
}

/** A gain or loss in percent: mint with a plus, red with a minus, grey when there is none. */
export function GainPill({ pct }: { pct: number | null }) {
  if (pct === null) return <Pill>No gain yet</Pill>;
  return <Pill tone={pct >= 0 ? "good" : "bad"}>{`${pct >= 0 ? "+" : "-"}${Math.abs(pct).toFixed(0)}%`}</Pill>;
}

/** One number that matters, with what it is. */
export function StatTile({ icon: Icon, label, value, tone, hint }: { icon: LucideIcon; label: string; value: ReactNode; tone?: "good" | "bad"; hint?: string }) {
  return (
    <div className="tex-hover flex flex-col gap-2 border border-border bg-secondary p-4 transition-colors duration-300 hover:border-primary/50">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Icon className="size-4 text-primary" strokeWidth={1.75} aria-hidden /> {label}
      </div>
      <div className={cn("font-heading text-2xl font-bold tabular-nums sm:text-3xl", tone === "good" && "text-primary", tone === "bad" && "text-destructive")}>{value}</div>
      {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}

/** A box with a titled header, for a group of related things. */
export function Section({ icon: Icon, title, action, children, className }: { icon?: LucideIcon; title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={cn("flex flex-col border border-border bg-secondary", className)}>
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <h2 className="flex items-center gap-2 text-base font-bold">
          {Icon && <Icon className="size-4 text-primary" strokeWidth={1.75} aria-hidden />} {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** What a part shows when there is nothing in it yet: what it is for and what to do. */
export function EmptyState({ icon: Icon, title, children, action }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
      <div className="grid size-12 place-items-center border border-border bg-background/60 text-primary">
        <Icon className="size-6" strokeWidth={1.5} aria-hidden />
      </div>
      <h3 className="font-heading text-lg font-medium">{title}</h3>
      {children && <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">{children}</p>}
      {action}
    </div>
  );
}

/** An on or off switch. Square, like everything here: the mint block slides to the right when it is on. */
export function Toggle({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={cn("relative h-7 w-12 shrink-0 border transition-colors duration-200", on ? "border-primary bg-primary/20" : "border-input bg-background/60")}>
      <span className={cn("absolute top-0.5 size-5 transition-all duration-200", on ? "left-[1.5rem] bg-primary" : "left-0.5 bg-muted-foreground")} />
    </button>
  );
}

/** One setting as a line: what it is and what it does on the left, the control on the right. */
export function SettingRow({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 border-b border-border/60 px-4 py-4 last:border-b-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="flex min-w-0 flex-col gap-0.5">
        <h3 className="text-sm font-bold">{title}</h3>
        {text && <p className="text-xs leading-relaxed text-muted-foreground">{text}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}
