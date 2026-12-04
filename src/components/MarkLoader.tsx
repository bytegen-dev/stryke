import { cn } from "@/lib/utils";
import { MARK } from "@/lib/brand";

/**
 * The loading mark: the Stryke bolt, faint, with a solid copy striking down through it from top to bottom, holding, then fading
 * and striking again. It takes the colour of the text around it, so it works on a mint button, a grey label and a dark card
 * alike. With animations reduced it is just the still mark.
 */
export function MarkLoader({ className, label }: { className?: string; label?: string }) {
  return (
    <svg viewBox={MARK.viewBox} className={cn("mark-loader size-4 shrink-0", className)} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} focusable={false}>
      <path d={MARK.d} fill="currentColor" fillRule="evenodd" opacity="0.3" />
      <g className="mark-loader-fill">
        <path d={MARK.d} fill="currentColor" fillRule="evenodd" />
      </g>
    </svg>
  );
}
