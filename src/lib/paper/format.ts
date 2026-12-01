/** A price in SOL for one token, which can be a tiny fraction: written out in full to three significant digits, never as 2.9e-8. */
export function fmtPrice(sol: number): string {
  if (!Number.isFinite(sol) || sol <= 0) return "0";
  if (sol >= 1) return sol.toLocaleString("en-US", { maximumFractionDigits: 4 });
  return Number(sol.toPrecision(3)).toLocaleString("en-US", { maximumFractionDigits: 18 });
}
