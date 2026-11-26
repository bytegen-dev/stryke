import { cn } from "@/lib/utils";

/**
 * The icon of the empty Overview: an eye, a wallet and a question mark, taking turns over ten seconds. The eye looks about and blinks for five of them, then melts
 * into the wallet, which tips over for three, then into the question mark, which bobs for two, and back to the eye. The timing is in the stylesheet (.cycle-*): each
 * icon grows out of a point and shrinks back into one as it takes over. With reduced motion it stays an eye.
 */
export function CyclingIcon({ className, strokeWidth = 1.5 }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("overflow-visible", className)} fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable={false}>
      <g className="cycle-eye">
        <g className="art-blink">
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
          <circle className="art-look" cx="12" cy="12" r="3" fill="currentColor" stroke="none" />
        </g>
      </g>
      <g className="cycle-wallet">
        <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
        <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
      </g>
      <g className="cycle-question">
        <path d="M8.5 8.5a3.5 3.5 0 1 1 5 3.15c-1 .5-1.5 1.1-1.5 2.35" />
        <path d="M12 18h.01" />
      </g>
    </svg>
  );
}
