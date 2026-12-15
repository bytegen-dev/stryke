import { gainText } from "@/lib/gain.ts";
import { ArrowLeftRight, BellRing, Crosshair, Info, LineChart, MessagesSquare, Radar, Search, Wallet } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { FitText } from "@/components/kit/FitText";
import { Marquee } from "@/components/kit/Marquee";
import { Hint } from "@/components/Hint";
import { cn } from "@/lib/utils";

type Tone = "good" | "bad" | "warn" | "muted";

/** What can be drawn as an icon: a Lucide icon or one of our own, such as the animated eye. */
export type IconComponent = React.ComponentType<{ className?: string; strokeWidth?: number }>;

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
  const cm = useTranslations("common");
  if (pct === null) return <Pill>{cm("noGainYet")}</Pill>;
  const text = gainText(pct);
  // A move too small to show even with decimals is 0%, neither a gain nor a loss.
  if (text === null) return <Pill>0%</Pill>;
  return <Pill tone={pct > 0 ? "good" : "bad"}>{text}</Pill>;
}

/** One number that matters, with what it is. */
export function StatTile({ icon: Icon, label, value, tone, hint, hintBad, action, controls, controlsBelow, corner, href, onPress, loading }: { icon: IconComponent; label: string; value: ReactNode; tone?: "good" | "bad"; hint?: string; /** The hint is a warning: shown in the danger colour. */ hintBad?: boolean; /** The value is being read or refreshed: the figure (or the dash standing in for it) shimmers until it is done. */ loading?: boolean; /** A control in the corner of the tile, such as a range switch. */ action?: ReactNode; /** A control that needs its own row under the figure, when the corner is too small for it. */ controls?: ReactNode; /** A control in the bottom right corner, such as a sync button. */ corner?: ReactNode; /** Makes the whole tile a link to the screen the number belongs to. A control in `action` or `corner` stays pressable on its own. */ href?: string; /** Makes the whole tile a button that does this, such as opening what the number counts. */ onPress?: () => void ; /** Put the controls at the foot, with the hint beside them, instead of between the value and the hint. */ controlsBelow?: boolean}) {
  return (
    <div className={cn("tex-hover corners relative flex h-full flex-col gap-2 border border-border bg-secondary p-4 transition-colors duration-300 hover:border-primary/50", (href || onPress) && "corners-move")}>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Icon className="size-4 text-primary" strokeWidth={1.75} aria-hidden /> {label}
        {action && <div className="relative z-10 ml-auto">{action}</div>}
      </div>
      <FitText className={cn("font-heading text-2xl font-bold tabular-nums sm:text-3xl", tone === "good" && "text-primary", tone === "bad" && "text-destructive")}>{loading ? <span className="shimmer" role="status" aria-label="Updating">{value}</span> : value}</FitText>
      {controls && !controlsBelow && <div className="relative z-10 w-fit">{controls}</div>}
      {controlsBelow ? (
        // One line: the controls, and the small print beside them, sliding when it is too long. The corner keeps its own room.
        <div className={cn("mt-auto flex min-h-6 items-center gap-3 pt-1", corner && "pr-11")}>
          {controls && <div className="relative z-10 shrink-0 has-[[data-wide]]:flex-1">{controls}</div>}
          {hint && <Marquee className={cn("relative z-10 min-w-0 flex-1 text-xs", hintBad ? "text-destructive" : "text-muted-foreground")}>{hint}</Marquee>}
        </div>
      ) : (
        hint && <Marquee className={cn("mt-auto pt-1 text-xs", hintBad ? "text-destructive" : "text-muted-foreground")}>{hint}</Marquee>
      )}
      {corner && <div className="absolute right-3 bottom-3 z-10">{corner}</div>}
      {/* The whole tile is the link: a layer over it. The controls above sit over this layer, so pressing one does not follow the link. */}
      {onPress && <button type="button" onClick={onPress} aria-label={label} className="absolute inset-0 focus-visible:outline-2 focus-visible:outline-ring" />}
      {href && <Link href={href} aria-label={label} className="absolute inset-0 focus-visible:outline-2 focus-visible:outline-ring" />}
    </div>
  );
}

/** One half of a SplitStatTile: a number, what it is, and where it goes. */
interface Half {
  icon: IconComponent;
  label: string;
  value: ReactNode;
  href: string;
}

/**
 * Two numbers in one tile, the size of any other tile, one above the other. A line runs between them that is not straight: it comes in diagonally from the top left
 * corner, runs level across the middle, and leaves diagonally for the bottom right corner. Each half is a link of that shape (clipped to it, so a tap on the diagonal goes
 * to the half it is in), and the words sit well inside their own half.
 */
export function SplitStatTile({ top, bottom }: { top: Half; bottom: Half }) {
  // The two shapes, in percentages of the tile, so they follow it at any size. They share the line: (0,0) (12,50) (88,50) (100,100).
  const UPPER = "[clip-path:polygon(0_0,100%_0,100%_100%,88%_50%,12%_50%)]";
  const LOWER = "[clip-path:polygon(0_0,12%_50%,88%_50%,100%_100%,0_100%)]";
  const half = ({ icon: Icon, label, value, href }: Half, shape: string, place: string) => (
    <Link href={href} aria-label={`${label}: ${typeof value === "number" || typeof value === "string" ? value : ""}`} className={cn("absolute inset-0 transition-colors hover:bg-primary/5 focus-visible:bg-primary/10 focus-visible:outline-none", shape)}>
      <span className={cn("absolute flex -translate-y-1/2 items-center gap-2", place)}>
        <Icon className="size-4 shrink-0 text-primary" strokeWidth={1.75} aria-hidden />
        <span className="text-xs text-muted-foreground">{label}</span>
        <span className="font-heading text-2xl font-bold tabular-nums">{value}</span>
      </span>
    </Link>
  );
  return (
    <div className="tex-hover corners corners-move relative h-full min-h-[6.75rem] border border-border bg-secondary transition-colors duration-300 hover:border-primary/50">
      {half(top, UPPER, "top-1/4 left-9")}
      {half(bottom, LOWER, "top-3/4 left-4")}
      <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full text-border">
        <polyline points="0,0 12,50 88,50 100,100" fill="none" stroke="currentColor" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

/** A box with a titled header, for a group of related things. */
export function Section({ icon: Icon, title, info, action, children, className, headerClassName, id }: { icon?: IconComponent; title: string; /** An explanation, shown in a tooltip from an info icon beside the title. */ info?: string; action?: ReactNode; children: ReactNode; className?: string; /** For the header row, such as a height to share with the box beside it. */ headerClassName?: string; /** An anchor, so a link can scroll to this box and light it. */ id?: string }) {
  return (
    <section id={id} aria-label={title} className={cn("flex flex-col border border-border bg-secondary", className)}>
      <div className={cn("flex items-center justify-between gap-3 border-b border-border px-4 py-3", headerClassName)}>
        <h2 className="flex items-center gap-2 text-base font-bold">
          {Icon && <Icon className="size-4 text-primary" strokeWidth={1.75} aria-hidden />} {title}
          {info && (
            <Hint text={info} className="inline-flex items-center font-normal text-muted-foreground no-underline hover:text-foreground">
              <Info className="size-4" aria-label={info} />
            </Hint>
          )}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** The small movement each page's icon makes in an empty card (see .empty-* in the stylesheet). An icon with its own life, such as the eye or the bot, is not here. */
const EMPTY_MOTION = new Map<IconComponent, string>([
  [BellRing, "empty-ring"],
  [Wallet, "empty-tilt"],
  [ArrowLeftRight, "empty-swap"],
  [Radar, "empty-pulse"],
  [Search, "empty-wiggle"],
  [MessagesSquare, "empty-bob"],
  [LineChart, "empty-draw"],
  [Crosshair, "empty-aim"],
]);

/** What a part shows when there is nothing in it yet: what it is for and what to do. */
export function EmptyState({ icon: Icon, title, children, action }: { icon: IconComponent; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-10 text-center">
      <div className="grid size-12 place-items-center border border-border bg-background/60 text-primary">
        <Icon className={cn("size-6", EMPTY_MOTION.get(Icon))} strokeWidth={1.5} aria-hidden />
      </div>
      <h3 className="font-heading text-lg font-medium">{title}</h3>
      {children && <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">{children}</p>}
      {action}
    </div>
  );
}

/** An on or off switch. Square, like everything here: the mint block slides to the right when it is on. The track pads the knob evenly on all four sides (3px). */
export function Toggle({ on, onChange, label, className, disabled = false }: { on: boolean; onChange: (on: boolean) => void; label: string; className?: string; /** Greyed out and not pressable, because another setting it depends on is off. */ disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} className={cn("flex h-7 w-12 shrink-0 items-center border p-[3px] transition-colors duration-200", on ? "border-primary bg-primary/20" : "border-input bg-background/60", disabled && "pointer-events-none opacity-40", className)}>
      <span className={cn("size-5 transition-all duration-200", on ? "translate-x-5 bg-primary" : "translate-x-0 bg-muted-foreground")} />
    </button>
  );
}

/** One setting as a line: what it is and what it does on the left, the control on the right. */
export function SettingRow({ title, text, children, dim = false }: { title: string; text?: ReactNode; children: ReactNode; /** Fades the whole row: the setting does nothing while another one is off. */ dim?: boolean }) {
  return (
    <div className={cn("flex flex-col gap-3 border-b border-border/60 px-4 py-4 transition-opacity last:border-b-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6", dim && "opacity-60")}>
      <div className="flex min-w-0 flex-col gap-0.5">
        <h3 className="text-sm font-bold">{title}</h3>
        {text && <div className="text-xs leading-relaxed text-muted-foreground">{text}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

/** The eye of the CoTrader: it looks left and right and blinks now and then. It is the same shape as the Lucide eye, so it sits where that icon did. */
export function AnimatedEye({ className, strokeWidth = 1.5 }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("overflow-visible", className)} fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable={false}>
      <g className="art-blink">
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
        <circle className="art-look" cx="12" cy="12" r="3" fill="currentColor" stroke="none" />
      </g>
    </svg>
  );
}

/** A keyboard key as a small keycap: a square box with the key in it. Used for shortcuts (⌘ K), which are written as one keycap per key. */
export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return <kbd className={cn("inline-grid h-7 min-w-7 place-items-center border border-input bg-secondary px-1.5 font-mono text-sm font-bold leading-none text-foreground shadow-[0_1px_0_0_var(--border)]", className)}>{children}</kbd>;
}
