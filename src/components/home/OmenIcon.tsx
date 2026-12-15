import type { LucideIcon } from "lucide-react";
import { forwardRef } from "react";

/** A comet, the oldest omen there is: a star for a head and its tails behind it. Drawn like the line icons beside it, and usable wherever one of them is. */
export const OmenIcon = forwardRef<SVGSVGElement, React.SVGProps<SVGSVGElement>>(function OmenIcon(props, ref) {
  return (
    <svg ref={ref} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden {...props}>
      <path d="M16 10.5 17.3 14 21 15.5 17.3 17 16 20.5 14.7 17 11 15.5 14.7 14Z" />
      <path d="M11 11 3 3M15 7.5 11.5 4M8 14.5 4.5 11" />
    </svg>
  );
}) as unknown as LucideIcon;
