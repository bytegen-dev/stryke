/**
 * Pays the network fee of a token transfer from prepaid credit, through Ghost's relayer: the wallet signs the transfer, the relayer co-signs as fee payer and sends it, and the
 * credit (a "gas note" kept in the server's environment, never sent to a browser) is debited. Only a USDC transfer to one wallet is sponsored.
 */

const DEFAULT_RELAYER = "https://gas.ghostlabshq.xyz";
const TIMEOUT_MS = 15_000;

/** The relayer's address, without a trailing slash. */
const relayerUrl = (): string => (process.env.GHOST_GAS_RELAYER_URL?.trim() || DEFAULT_RELAYER).replace(/\/+$/, "");

/** The prepaid credit, or null when none is set. */
const note = (): string | null => process.env.GHOST_GAS_NOTE?.trim() || null;

/** Whether fees can be sponsored: a note is set. */
export const ghostEnabled = (): boolean => note() !== null;

/** A refusal the person can be told about, in words that do not mention how the server is set up. */
export class GhostError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function call(path: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const gasNote = note();
  if (!gasNote) throw new GhostError("Fees can't be covered right now.", 503);
  let res: Response;
  try {
    res = await fetch(`${relayerUrl()}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...body, gasNote }),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new GhostError("Fees can't be covered right now. Try again in a moment.", 503);
  }
  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok || !json) {
    // The relayer's own words (a rate limit, an amount it will not sponsor) help the person; credit running out is ours to fix, so it is only said generally.
    const said = typeof json?.error === "string" ? json.error : "";
    // What the relayer answered goes in the server's log (never the note), so a refusal can be told apart from a failure of ours.
    console.warn(`[ghost] ${path} answered ${res.status}: ${said || "no message"}`);
    if (res.status === 402) throw new GhostError("Fees can't be covered right now.", 503);
    if (res.status === 429) {
      const wait = typeof json?.retryAfterSec === "number" && json.retryAfterSec > 0 ? Math.ceil(json.retryAfterSec / 60) : 0;
      throw new GhostError(wait > 0 ? `Ghost Gas has covered the most transfers it allows for now. Try again in about ${wait} minute${wait === 1 ? "" : "s"}.` : "Ghost Gas has covered the most transfers it allows for now. Try again in a little while.", 429);
    }
    throw new GhostError(said && said.length < 200 ? said : "The fee couldn't be covered for this transfer.", res.status >= 400 && res.status < 500 ? 400 : 502);
  }
  return json;
}

/** An unsigned transfer (base64) with the relayer as fee payer, for the wallet to sign. `amount` is in the token's smallest units. */
export async function prepareSponsored(input: { from: string; to: string; mint: string; amount: string }): Promise<{ transaction: string }> {
  const out = await call("/v1/gas/prepare", input);
  if (typeof out.transaction !== "string") throw new GhostError("The fee couldn't be covered for this transfer.", 502);
  return { transaction: out.transaction };
}

/** Sends a transfer the wallet has signed (base64): the relayer co-signs as fee payer and broadcasts it. Returns its signature. */
export async function submitSponsored(transaction: string): Promise<{ signature: string }> {
  const out = await call("/v1/gas/submit", { transaction });
  if (typeof out.signature !== "string") throw new GhostError("The transfer couldn't be sent.", 502);
  return { signature: out.signature };
}
