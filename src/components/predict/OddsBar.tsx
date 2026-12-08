import { cn } from "@/lib/utils";

/** The chance of YES as a bar: mint for YES, the cool accent for NO, with a thin gap where they meet. */
export function OddsBar({ chance, className }: { chance: number; className?: string }) {
  const yes = Math.round(Math.min(1, Math.max(0, chance)) * 100);
  return (
    <div aria-hidden className={cn("flex h-1.5 w-full gap-px", className)}>
      <span className="bg-primary transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${yes}%` }} />
      <span className="flex-1 bg-accent/70" />
    </div>
  );
}
