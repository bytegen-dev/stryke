/** How token numbers are written: prices in dollars with as many digits as a small price needs, big numbers in short form, changes with a sign. */

/** A dollar price: cents for a normal price, and enough digits that a tiny one does not read as zero ($0.00001234). */
export function fmtPrice(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "n/a";
  const abs = Math.abs(n);
  if (abs >= 1000) return n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  if (abs >= 1) return n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (abs === 0) return "$0.00";
  // Four significant digits: 0.1234, 0.01234, 0.000001234.
  const decimals = Math.min(12, Math.max(2, 3 - Math.floor(Math.log10(abs))));
  return `${n < 0 ? "-" : ""}$${abs.toFixed(decimals)}`;
}

/** A big dollar amount in short form: $1.2M, $345K. */
export function fmtCompactUsd(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n) || n <= 0) return "n/a";
  return `$${new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(n)}`;
}

/** A percent change with its sign: +12.3% or -4.5%. */
export function fmtChange(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "n/a";
  const abs = Math.abs(n);
  return `${n >= 0 ? "+" : "-"}${abs >= 100 ? abs.toFixed(0) : abs.toFixed(abs >= 10 ? 1 : 2)}%`;
}
