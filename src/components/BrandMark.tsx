import { cn } from "@/lib/utils";
import { MARK, WORDMARK } from "@/lib/brand";

/**
 * The Stryke mark, the lightning-bolt Y. Drawn inline in the accent colour (text-primary), so it follows the theme, the chosen
 * accent and high contrast. Decorative: the name is written beside it or in the link's label.
 *
 * When the link around it (class bolt-hover) is hovered or focused, it strikes: a bright band runs down the bolt from the arms to
 * the tip, the bolt flickers, and two sparks fly off the tip. Nothing moves with reduced motion. See .bolt-* in globals.css.
 */
export function BrandMark({ size, className }: { size: number; className?: string; priority?: boolean }) {
  return (
    <svg viewBox={MARK.viewBox} width={size} height={size} overflow="visible" className={cn("bolt shrink-0 text-primary", className)} aria-hidden focusable={false}>
      <path d={MARK.d} fill="currentColor" fillRule="evenodd" className="bolt-body" />
      <g className="bolt-flash">
        <path d={MARK.d} fillRule="evenodd" />
      </g>
      {/* Sparks: three short rays fanning out from the tip of the bolt (at 246, 901). */}
      <g className="bolt-sparks" stroke="currentColor" strokeWidth="34" strokeLinecap="round">
        <path d="M196 911 L120 931" />
        <path d="M236 956 L226 1026" />
        <path d="M286 941 L336 991" />
      </g>
    </svg>
  );
}

/** The Stryke wordmark, in the text colour. Its height is set by the class (for example h-6); the width follows. Decorative, like the mark. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <svg viewBox={WORDMARK.viewBox} className={cn("w-auto shrink-0 text-foreground", className)} aria-hidden focusable={false}>
      <path d={WORDMARK.d} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}
