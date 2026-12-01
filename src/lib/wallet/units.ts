/** A typed amount as a whole number of the token's smallest units, without going through floating point. Null when it is not a plain amount. */
export function toBaseUnits(text: string, decimals: number): string | null {
  const m = /^(\d*)(?:\.(\d*))?$/.exec(text.trim());
  if (!m || (m[1] === "" && (m[2] ?? "") === "")) return null;
  const fraction = (m[2] ?? "").padEnd(decimals, "0");
  if (fraction.length > decimals && /[1-9]/.test(fraction.slice(decimals))) return null;
  const whole = `${m[1] || "0"}${fraction.slice(0, decimals)}`.replace(/^0+(?=\d)/, "");
  return whole === "0" ? null : whole;
}
