import { MARK } from "@/lib/brand";

/** How many slices the logo is built from, a pixel and a half apart: its thickness. */
const SLICES = 20;

/**
 * The Stryke mark given depth by stacking slices of it, swinging on its upright axis. It is drawn in the current text colour, its sides fainter than its faces,
 * so it sits quietly on whatever it is placed on. Give it a size.
 */
export function Mark3d({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`[perspective:900px] ${className}`}>
      <div className="mark3d relative size-full [transform-style:preserve-3d]">
        {Array.from({ length: SLICES }, (_, i) => (
          <svg key={i} viewBox={MARK.viewBox} overflow="visible" className="absolute inset-0 size-full" style={{ transform: `translateZ(${(i - SLICES / 2) * 1.5}px)` }}>
            <path d={MARK.d} fillRule="evenodd" fill="currentColor" fillOpacity={i === SLICES - 1 || i === 0 ? 0.2 : 0.045} />
          </svg>
        ))}
      </div>
    </div>
  );
}
