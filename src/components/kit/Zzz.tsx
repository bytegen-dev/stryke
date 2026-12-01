import { cn } from "@/lib/utils";

/** The sign for sleep mode: zzz. It drifts when `on` is set, and when the row it sits in (a `zzz-row`) is pointed at; otherwise it keeps still. */
export function Zzz({ on = false, className }: { on?: boolean; className?: string }) {
  return (
    <span aria-hidden className={cn("inline-flex items-end gap-px font-heading font-bold leading-none text-primary", on && "zzz-on", className)}>
      <span className="zzz-z text-[0.6em]">z</span>
      <span className="zzz-z text-[0.8em]">z</span>
      <span className="zzz-z text-[1em]">z</span>
    </span>
  );
}
