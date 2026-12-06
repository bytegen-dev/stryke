import { useId, type SVGProps } from "react";

type Props = Omit<SVGProps<SVGSVGElement>, "ref"> & { size?: string | number; variant?: "mono" | "branded" | "background" };

const TEAL = ["#1f5c74", "#2b7f9c", "#3590ad", "#3d9cba", "#4bb6d0"];
const INK = "#0b2a30";

/**
 * Elysium's mark, drawn here because web3icons has none for it (it carries Hyperliquid's). Same props as a web3icons network icon:
 * `branded` keeps the chain's colours, `mono` draws it in the text colour.
 */
export function ElysiumMark({ size = 24, variant = "branded", ...props }: Props) {
  const id = useId();
  const mono = variant === "mono";
  const ink = mono ? "currentColor" : INK;
  const fill = (i: number) => (mono ? "currentColor" : TEAL[i]);
  const band = "M-116 66 L0 0 L116 66 V104 L0 38 L-116 104 Z";
  const side = "M-82 47 L0 0 L82 47 V85 L0 38 L-82 85 Z";
  const stripes = (
    <g fill="none" stroke={ink} strokeWidth="13">
      <path d="M-86 112 L0 62 L86 112" />
      <path d="M-58 126 L0 92 L58 126" />
      <path d="M-30 138 L0 120 L30 138" />
    </g>
  );
  const sideStripes = (
    <g fill="none" stroke={ink} strokeWidth="13">
      <path d="M-64 96 L0 60 L64 96" />
      <path d="M-40 108 L0 86 L40 108" />
      <path d="M-18 118 L0 108 L18 118" />
    </g>
  );
  const row = (x: number, y: number, i: number, wide: boolean) => (
    <g transform={`translate(${x} ${y})`}>
      <path d={wide ? band : side} fill={fill(i)} />
      {wide ? stripes : sideStripes}
    </g>
  );
  return (
    <svg viewBox="0 0 448 448" width={size} height={size} role="img" aria-label="Elysium" {...props}>
      <defs>
        <clipPath id={id}>
          <circle cx="224" cy="224" r="209" />
        </clipPath>
      </defs>
      <circle cx="224" cy="224" r="217" fill={mono ? "none" : "#fff"} stroke={ink} strokeWidth="14" />
      <g clipPath={`url(#${id})`}>
        {row(224, 32, 0, true)}
        {row(112, 95, 1, false)}
        {row(336, 95, 1, false)}
        {row(224, 150, 2, true)}
        {row(112, 213, 3, false)}
        {row(336, 213, 3, false)}
        {row(224, 272, 4, true)}
      </g>
    </svg>
  );
}
