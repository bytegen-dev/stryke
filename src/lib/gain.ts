/** A gain or loss in percent as text: two decimals under 1%, one under 10%, none above, so a small move shows as one instead of rounding to nothing. Null when it is 0.00%. */
export function gainText(pct: number): string | null {
  const a = Math.abs(pct);
  const digits = a < 1 ? 2 : a < 10 ? 1 : 0;
  const shown = Number(a.toFixed(digits));
  if (shown === 0) return null;
  return `${pct > 0 ? "+" : "-"}${shown.toFixed(digits)}%`;
}
