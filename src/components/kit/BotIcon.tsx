import { cn } from "@/lib/utils";

/**
 * The CoTrader's face, drawn the same as the Lucide bot so it sits where that icon did, but alive: it floats a little and blinks now and then. Reduced motion stops it,
 * through the rule for all animations in the stylesheet.
 */
export function BotIcon({ className, strokeWidth = 2 }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={cn("bot-idle", className)}>
      <path d="M12 8V4H8" />
      <rect width="16" height="12" x="4" y="8" rx="2" />
      <path d="M2 14h2" />
      <path d="M20 14h2" />
      <path className="bot-eye" d="M15 13v2" />
      <path className="bot-eye" d="M9 13v2" />
    </svg>
  );
}
