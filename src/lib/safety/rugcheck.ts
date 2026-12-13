/** RugCheck's verdict on a Solana coin: "risky" when it lists a risk it calls a danger. Its warnings (a name that can still be changed, say) do not count. */
export type Rug = "good" | "risky";

export function assessRug(report: unknown): Rug | null {
  const risks = (report as { risks?: unknown } | null)?.risks;
  if (!Array.isArray(risks)) return null;
  return risks.some((r) => (r as { level?: unknown } | null)?.level === "danger") ? "risky" : "good";
}

/** Only the coin's address is sent. Null when RugCheck cannot be read. */
export async function rugCheck(mint: string, ask: typeof fetch = fetch): Promise<Rug | null> {
  try {
    const res = await ask(`https://api.rugcheck.xyz/v1/tokens/${mint}/report/summary`, { signal: AbortSignal.timeout(6_000), cache: "no-store" });
    return res.ok ? assessRug(await res.json()) : null;
  } catch {
    return null;
  }
}
