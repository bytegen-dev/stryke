import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/** A small blocky picture made from an address, so each wallet or coin is recognisable at a glance. The same address always gives the same picture. */
/** Twenty-five numbers from an address, the same every time (a small hash, stepped). */
function bits(address: string): number[] {
  let h = 2166136261;
  for (let i = 0; i < address.length; i++) h = Math.imul(h ^ address.charCodeAt(i), 16777619) >>> 0;
  const out: number[] = [];
  for (let i = 0; i < 20; i++) {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    out.push(h % 100);
  }
  return out;
}

export function WalletAvatar({ address, size = 40, className }: { address: string; size?: number; className?: string }) {
  const n = bits(address);
  const hue = 150 + (n[0] % 60); // mint to blue-teal, the app's own range
  const on = `hsl(${hue} 62% 58%)`;
  const cm = useTranslations("common");
  const rects: React.ReactNode[] = [];
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 5; x++) {
      const mirrored = x < 3 ? x : 4 - x; // left-right symmetry reads as a face or a flag
      if (n[1 + y * 3 + mirrored] < 52) rects.push(<rect key={`${x}${y}`} x={x} y={y} width="1" height="1" />);
    }
  }
  return (
    <svg viewBox="-0.5 -0.5 6 6" width={size} height={size} role="img" aria-label={cm("pictureFor", { address })} className={cn("shrink-0 border border-border bg-background", className)} fill={on} shapeRendering="crispEdges">
      {rects}
    </svg>
  );
}
