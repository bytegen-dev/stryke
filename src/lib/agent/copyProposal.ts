import { describeChange, parseChange, type CopyChange } from "../copy/change.ts";
import type { CopySub } from "../copy/store.ts";
import { isEvmAddress } from "../perps/signed.ts";

/**
 * A change to copy trading a CoTrader suggests (follow a trader, stop a copy, or change whether it asks first and its notifications). Like every suggestion it places nothing: the
 * person reviews it in a dialog and agrees there, and a copy that trades a wallet of theirs also needs that wallet to sign it before the server makes the change.
 */
export interface CopyProposal {
  kind: "copy";
  change: CopyChange;
  /** The sentence that says what it does, for the card. */
  summary: string;
}

export const isCopyProposal = (p: unknown): p is CopyProposal => !!p && typeof p === "object" && (p as { kind?: unknown }).kind === "copy";

export type CleanedCopy = { ok: true; proposal: CopyProposal } | { ok: false; error: string };

/** A proposal from what the model sent, checked against the person's own copies, or a plain sentence for the model saying what is wrong. Never throws. */
export function cleanCopyProposal(input: unknown, subs: CopySub[]): CleanedCopy {
  const parsed = parseChange(input, subs);
  if (!parsed.ok) return parsed;
  if (parsed.change.action === "follow") {
    const f = parsed.change;
    if (subs.some((s) => s.status === "active" && s.mode === f.mode && s.wallet === f.wallet && s.lead === f.lead)) return { ok: false, error: "They already follow this trader that way." };
  }
  return { ok: true, proposal: { kind: "copy", change: parsed.change, summary: describeChange(parsed.change, parsed.sub) } };
}

/** What a saved proposal must look like to be shown again. The server checks the change again whenever it is made, so this only keeps the shape sane. */
export function readCopyProposal(v: unknown): CopyProposal | null {
  const p = v as { kind?: unknown; change?: Record<string, unknown>; summary?: unknown } | null;
  if (!p || p.kind !== "copy" || typeof p.summary !== "string" || !p.change || typeof p.change !== "object") return null;
  const c = p.change;
  const summary = p.summary.slice(0, 300);
  if (c.action === "follow") {
    if (!isEvmAddress(c.lead) || (c.mode !== "live" && c.mode !== "demo" && c.mode !== "watch") || !c.settings || typeof c.settings !== "object") return null;
    const s = c.settings as Record<string, unknown>;
    if (typeof s.amount !== "number" || typeof s.leverage !== "number" || typeof s.maxEntry !== "number") return null;
    return {
      kind: "copy",
      summary,
      change: {
        action: "follow",
        mode: c.mode,
        lead: c.lead.toLowerCase(),
        leadName: typeof c.leadName === "string" ? c.leadName.slice(0, 40) : "",
        wallet: typeof c.wallet === "string" && (c.wallet === "" || isEvmAddress(c.wallet)) ? c.wallet.toLowerCase() : "",
        settings: { sizing: s.sizing === "fixed" ? "fixed" : "ratio", amount: s.amount, leverage: s.leverage, maxEntry: s.maxEntry, skip: Array.isArray(s.skip) ? s.skip.filter((x): x is string => typeof x === "string").slice(0, 30) : [] },
        confirm: c.confirm === true,
        notify: c.notify !== false,
      },
    };
  }
  if ((c.action === "stop" || c.action === "edit") && typeof c.subId === "string" && c.subId.length <= 64) {
    if (c.action === "stop") return { kind: "copy", summary, change: { action: "stop", subId: c.subId } };
    return { kind: "copy", summary, change: { action: "edit", subId: c.subId, ...(typeof c.confirm === "boolean" ? { confirm: c.confirm } : {}), ...(typeof c.notify === "boolean" ? { notify: c.notify } : {}) } };
  }
  return null;
}
