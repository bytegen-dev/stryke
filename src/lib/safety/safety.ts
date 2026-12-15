/**
 * What makes a coin dangerous to hold, read from the coin itself. "danger" means it can be taken, frozen or not sold back; "caution" means someone keeps a power worth
 * knowing about. "none" means none of these were found, which is not a promise that it can be sold: a sale is only tried on a coin's own page (sellTest.ts). "unknown" means it could not be read.
 */
export type Level = "danger" | "caution" | "none" | "unknown";
export type Code =
  | "freeze" | "delegate" | "frozenDefault" | "nonTransferable" | "hook" | "fee" | "mint" | "pausable"
  | "honeypot" | "cannotSell" | "cannotBuy" | "ownerChange" | "sellTax" | "buyTax" | "blacklist" | "hiddenOwner" | "closedSource" | "sellFailed" | "rugRisk";
export interface Reason { code: Code; percent?: number }
export interface Safety { level: Level; reasons: Reason[]; /** A holder's sale was tried (Solana). Absent when none could be. */ sellTest?: "sold" | "failed"; /** RugCheck's verdict (Solana, a coin's own page). */ rug?: "good" | "risky"; /** When the oldest of these was checked (ms). */ checkedAt?: number }

/** The coin's safety with what a test sale found: one that did not run is worth a caution, not proof of a trap. */
export function withSellTest(safety: Safety, test: "sold" | "failed" | null): Safety {
  if (!test || safety.level === "unknown") return safety;
  if (test === "sold") return { ...safety, sellTest: test };
  return { level: safety.level === "danger" ? "danger" : "caution", reasons: [...safety.reasons, { code: "sellFailed" }], sellTest: test };
}

/** The coin's safety with RugCheck's verdict: a danger it lists is worth a caution here, as its rules are its own. */
export function withRug(safety: Safety, rug: "good" | "risky" | null): Safety {
  if (!rug || safety.level === "unknown") return safety;
  if (rug === "good") return { ...safety, rug };
  return { ...safety, level: safety.level === "danger" ? "danger" : "caution", reasons: [...safety.reasons, { code: "rugRisk" }], rug };
}

export const UNKNOWN: Safety = { level: "unknown", reasons: [] };
const DANGER: ReadonlySet<Code> = new Set<Code>(["freeze", "delegate", "frozenDefault", "nonTransferable", "hook", "honeypot", "cannotSell", "cannotBuy", "ownerChange"]);

/** Large dollar and bitcoin tokens whose issuer keeps these powers by law. Their powers are still listed, as a caution. */
const KNOWN_ISSUERS: ReadonlySet<string> = new Set([
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", // PYUSD
  "cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij", // cbBTC
]);

/** A fee or tax of at least this much on a trade makes a coin a trap rather than a cost. */
const TRAP_PERCENT = 30;
/** Up to this much is an ordinary cost: the check passes, still saying how much, and alone it raises no caution. */
const FAIR_PERCENT = 3;
const fair = (r: Reason) => (r.code === "fee" || r.code === "sellTax" || r.code === "buyTax") && (r.percent ?? 0) <= FAIR_PERCENT;

function verdict(reasons: Reason[], trusted = false): Safety {
  const bad = reasons.some((r) => DANGER.has(r.code) || ((r.code === "fee" || r.code === "sellTax") && (r.percent ?? 0) >= TRAP_PERCENT));
  return { level: bad && !trusted ? "danger" : reasons.some((r) => !fair(r)) ? "caution" : "none", reasons };
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

/** A Solana mint account as an RPC node parses it (`jsonParsed`). Anything that is not a mint is unknown. */
export function assessMint(address: string, account: unknown): Safety {
  const parsed = obj(obj(obj(account).data).parsed);
  if (parsed.type !== "mint") return UNKNOWN;
  const info = obj(parsed.info);
  const reasons: Reason[] = [];
  if (info.freezeAuthority) reasons.push({ code: "freeze" });
  if (info.mintAuthority) reasons.push({ code: "mint" });
  for (const e of Array.isArray(info.extensions) ? info.extensions : []) {
    const name = obj(e).extension;
    const state = obj(obj(e).state);
    if (name === "permanentDelegate" && state.delegate) reasons.push({ code: "delegate" });
    if (name === "nonTransferable") reasons.push({ code: "nonTransferable" });
    if (name === "defaultAccountState" && state.accountState === "frozen") reasons.push({ code: "frozenDefault" });
    if (name === "transferHook" && state.programId) reasons.push({ code: "hook" });
    if (name === "pausableConfig" && state.authority) reasons.push({ code: "pausable" });
    if (name === "transferFeeConfig") {
      const percent = Number(obj(state.newerTransferFee).transferFeeBasisPoints) / 100;
      if (percent > 0) reasons.push({ code: "fee", percent });
    }
  }
  return verdict(reasons, KNOWN_ISSUERS.has(address));
}

/** GoPlus's token security record for an EVM token. Its flags are "1" or "0"; a tax is a fraction ("0.05" is 5%). */
export function assessEvm(record: unknown): Safety {
  const r = obj(record);
  if (!Object.keys(r).length) return UNKNOWN;
  const yes = (k: string) => r[k] === "1";
  const tax = (k: string) => Math.round(Number(r[k] || 0) * 1000) / 10;
  const reasons: Reason[] = [];
  if (yes("is_honeypot")) reasons.push({ code: "honeypot" });
  if (yes("cannot_sell_all")) reasons.push({ code: "cannotSell" });
  if (yes("cannot_buy")) reasons.push({ code: "cannotBuy" });
  if (yes("owner_change_balance")) reasons.push({ code: "ownerChange" });
  if (tax("sell_tax") >= 1) reasons.push({ code: "sellTax", percent: tax("sell_tax") });
  if (tax("buy_tax") >= 1) reasons.push({ code: "buyTax", percent: tax("buy_tax") });
  if (yes("transfer_pausable")) reasons.push({ code: "pausable" });
  if (yes("is_blacklisted")) reasons.push({ code: "blacklist" });
  if (yes("is_mintable")) reasons.push({ code: "mint" });
  if (yes("hidden_owner")) reasons.push({ code: "hiddenOwner" });
  if (r.is_open_source === "0") reasons.push({ code: "closedSource" });
  return verdict(reasons);
}

/** What is looked for on each kind of chain, and the findings that fail each check. */
const SOLANA_CHECKS = { freeze: ["freeze", "frozenDefault"], mint: ["mint"], move: ["delegate"], fee: ["fee"], transfer: ["nonTransferable", "hook", "pausable"] } satisfies Record<string, Code[]>;
const EVM_CHECKS = { sell: ["honeypot", "cannotSell"], buy: ["cannotBuy"], tax: ["sellTax", "buyTax"], owner: ["ownerChange", "hiddenOwner"], pause: ["pausable", "blacklist"], mint: ["mint"], code: ["closedSource"] } satisfies Record<string, Code[]>;
export type Check = keyof typeof SOLANA_CHECKS | keyof typeof EVM_CHECKS | "sale" | "rug";

/**
 * Every check made on a coin that was read, each with what it found (nothing when it passed). A coin whose code is not published cannot be checked for the rest, so
 * only what was found is listed for it, with no passes. A fee or tax small enough to pass is given as `percent`.
 */
export function checklist(safety: Safety, chain: string): { check: Check; found: Reason[]; percent?: number }[] {
  if (safety.level === "unknown") return [];
  const checks = Object.entries(chain === "solana" ? SOLANA_CHECKS : EVM_CHECKS) as [Check, Code[]][];
  const all: { check: Check; found: Reason[]; percent?: number }[] = checks.map(([check, codes]) => {
    const here = safety.reasons.filter((r) => codes.includes(r.code));
    const percent = Math.max(0, ...here.filter(fair).map((r) => r.percent ?? 0));
    return { check, found: here.filter((r) => !fair(r)), ...(percent ? { percent } : {}) };
  });
  // The test sale leads: it is the question people have. No line when none could be tried.
  if (safety.sellTest) all.unshift({ check: "sale", found: safety.reasons.filter((r) => r.code === "sellFailed") });
  if (safety.rug) all.push({ check: "rug", found: safety.reasons.filter((r) => r.code === "rugRisk") });
  return safety.reasons.some((r) => r.code === "closedSource") ? all.filter((c) => c.found.length) : all;
}
