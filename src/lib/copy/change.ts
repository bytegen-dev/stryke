import { parseSettings, type CopySettings } from "../perps/copy.ts";
import type { TypedData } from "../perps/hyperliquid.ts";
import { isEvmAddress } from "../perps/signed.ts";
import type { CopySub, SubMode } from "./store.ts";

/**
 * A change to the person's copy trading that a CoTrader suggests: follow a trader, stop following one, or switch a copy between copying at once and asking first, and its
 * notifications. It is only ever a suggestion: the person reviews it in a dialog, and for a copy that trades a wallet of theirs (live) that wallet has to sign it before the server
 * makes it. Pure: nothing here reads or writes anything.
 */
export type CopyChange =
  | { action: "follow"; mode: SubMode; lead: string; leadName: string; wallet: string; settings: CopySettings; confirm: boolean; notify: boolean }
  | { action: "stop"; subId: string }
  | { action: "edit"; subId: string; confirm?: boolean; notify?: boolean };

export type ParsedChange = { ok: true; change: CopyChange; sub: CopySub | null } | { ok: false; error: string };

const WATCH_SETTINGS: CopySettings = { sizing: "ratio", amount: 0, leverage: 1, maxEntry: 0, skip: [] };

/** A change from what was sent, checked against the person's own copies, or a plain sentence saying what is wrong. Never throws. */
export function parseChange(input: unknown, subs: CopySub[]): ParsedChange {
  const b = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  if (b.action === "follow") {
    const mode: SubMode | null = b.mode === "live" || b.mode === "demo" || b.mode === "watch" ? b.mode : null;
    if (!mode) return { ok: false, error: 'mode must be "live", "demo" or "watch".' };
    if (!isEvmAddress(b.lead)) return { ok: false, error: "Give the trader's address (0x…), as get_top_traders or get_trader shows it." };
    let wallet = "";
    if (mode === "live") {
      if (!isEvmAddress(b.wallet)) return { ok: false, error: "A live copy needs the EVM wallet it trades for." };
      wallet = b.wallet.toLowerCase();
      if (wallet === b.lead.toLowerCase()) return { ok: false, error: "That is the person's own wallet, not a trader to follow." };
    }
    let settings = WATCH_SETTINGS;
    if (mode !== "watch") {
      const s = parseSettings(b);
      if (!s.ok) return { ok: false, error: s.error };
      settings = s.value;
    }
    return {
      ok: true,
      sub: null,
      change: { action: "follow", mode, lead: b.lead.toLowerCase(), leadName: typeof b.leadName === "string" ? b.leadName.trim().slice(0, 40) : "", wallet, settings, confirm: mode !== "watch" && b.confirm === true, notify: b.notify !== false },
    };
  }
  if (b.action === "stop" || b.action === "edit") {
    const sub = typeof b.subId === "string" ? subs.find((s) => s.id === b.subId) : undefined;
    if (!sub) return { ok: false, error: "That copy was not found. Use an id from get_copy_trading." };
    if (sub.status !== "active") return { ok: false, error: "That copy is already stopped." };
    if (b.action === "stop") return { ok: true, sub, change: { action: "stop", subId: sub.id } };
    const confirm = typeof b.confirm === "boolean" ? b.confirm : undefined;
    const notify = typeof b.notify === "boolean" ? b.notify : undefined;
    if (confirm === undefined && notify === undefined) return { ok: false, error: "Say what to change: confirm (ask before each copy) or notify." };
    if (confirm !== undefined && sub.mode === "watch") return { ok: false, error: "A watch only follow trades nothing, so it has nothing to ask about. Only its notifications can change." };
    return { ok: true, sub, change: { action: "edit", subId: sub.id, ...(confirm !== undefined ? { confirm } : {}), ...(notify !== undefined ? { notify } : {}) } };
  }
  return { ok: false, error: 'action must be "follow", "stop" or "edit".' };
}

/** The wallet that has to sign this change, or null when none does (a demo or watch follow trades nothing of theirs). */
export function signerOf(change: CopyChange, sub: CopySub | null): string | null {
  if (change.action === "follow") return change.mode === "live" ? change.wallet : null;
  return sub && sub.mode === "live" ? sub.wallet : null;
}

const shortAddress = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const trader = (name: string, lead: string) => (name ? `${name} (${shortAddress(lead)})` : shortAddress(lead));
const usd = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

/** The one line that says what the change does: what the wallet is asked to sign and what the person reads. */
export function describeChange(change: CopyChange, sub: CopySub | null): string {
  if (change.action === "follow") {
    if (change.mode === "watch") return `Watch ${trader(change.leadName, change.lead)}: tell me what they trade, copy nothing`;
    const s = change.settings;
    const size = s.sizing === "fixed" ? `${usd(s.amount)} margin for each trade` : `${usd(s.amount)} set aside, scaled to their account`;
    const kind = change.mode === "live" ? "Copy with real money" : "Copy in the demo account";
    return `${kind}: ${trader(change.leadName, change.lead)}, ${size}, ${s.leverage}x, at most ${usd(s.maxEntry)} an entry, ${change.confirm ? "ask me first" : "copy at once"}`;
  }
  const who = sub ? trader(sub.leadName, sub.lead) : "a copy";
  if (change.action === "stop") return `Stop following ${who}`;
  const parts: string[] = [];
  if (change.confirm !== undefined) parts.push(change.confirm ? "ask me before each copy" : "copy at once");
  if (change.notify !== undefined) parts.push(change.notify ? "notify me of each trade" : "no notifications");
  return `Change the copy of ${who}: ${parts.join(", ")}`;
}

/** The domain and chain id match the ones Hyperliquid's own signatures use, which every wallet here already signs. */
const ZERO = "0x0000000000000000000000000000000000000000" as const;

/** What the wallet signs to allow a change: the action, the trader, the wallet, a line saying it in words, and a time that has to be recent. */
export function changeTypedData(change: CopyChange, sub: CopySub | null, nonce: number): TypedData {
  const lead = change.action === "follow" ? change.lead : (sub?.lead ?? ZERO);
  const wallet = signerOf(change, sub) ?? ZERO;
  return {
    domain: { name: "Stryke copy trading", version: "1", chainId: 421614, verifyingContract: ZERO },
    types: {
      CopyChange: [
        { name: "action", type: "string" },
        { name: "trader", type: "address" },
        { name: "wallet", type: "address" },
        { name: "details", type: "string" },
        { name: "nonce", type: "uint64" },
      ],
    },
    primaryType: "CopyChange",
    message: { action: change.action, trader: lead, wallet, details: describeChange(change, sub), nonce },
  };
}
