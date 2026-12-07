import { encodeBase58 } from "../base58.ts";
import { httpsUrl } from "./search.ts";
import { webUrl, type HeliusAsset } from "./metadata.ts";
import { parseRugcheck, type Insiders } from "./rugcheck.ts";

/**
 * What is known about a token beyond its market: who made it, what it says about itself, where its links go, and what its creator can still do with it. Nearly all of it is
 * written by whoever made the token, so it is shown as a claim, never an instruction. Pure: the fetching is in lib/agent/names.ts.
 */
export interface TokenProject {
  description: string | null;
  website: string | null;
  twitter: string | null;
  telegram: string | null;
  discord: string | null;
  github: string | null;
  /** Where the token's own metadata file is. */
  metadataUri: string | null;
  /** The first creator its metadata names. */
  creatorAddress: string | null;
  /** Who can still create more of it, or null when that is given up (renounced). Undefined-as-null when it could not be read: see the `…Renounced` fields. */
  mintAuthority: string | null;
  freezeAuthority: string | null;
  /** True when the authority is given up, false when someone still holds it, null when it could not be read. */
  mintAuthorityRenounced: boolean | null;
  freezeAuthorityRenounced: boolean | null;
  tokenProgram: "token" | "token-2022" | null;
  /** Token-2022 extensions on the token, by name. */
  extensions: string[];
  /** The share of the supply in its ten biggest accounts, in percent. It counts liquidity pools and exchange wallets, which are often the biggest. Null when unknown. */
  top10HolderPercent: number | null;
  /** Groups of linked wallets and flagged big holders, from RugCheck's free report. Null when it could not be read. */
  insiders: Insiders | null;
  /** Plain-words signals worth knowing about, derived from the above. They are signals, not a verdict. */
  auditFlags: string[];
}

const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

/** Text from a token's own metadata: one line, control characters gone, cut short. */
export function cleanText(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
  return t || null;
}

export interface MintAccount {
  mintAuthority: string | null;
  freezeAuthority: string | null;
  supply: bigint;
  decimals: number;
}

/** A mint account's data (base64) as its authorities, supply and decimals: the layout both token programs share (an authority is a flag of four bytes then 32 for the address). Null when it is not an initialised mint. */
export function parseMintAccount(base64: string | null | undefined): MintAccount | null {
  if (!base64) return null;
  const b = Buffer.from(base64, "base64");
  if (b.length < 82 || b[45] !== 1) return null;
  return {
    mintAuthority: b.readUInt32LE(0) === 1 ? encodeBase58(b.subarray(4, 36)) : null,
    supply: b.readBigUInt64LE(36),
    decimals: b[44],
    freezeAuthority: b.readUInt32LE(46) === 1 ? encodeBase58(b.subarray(50, 82)) : null,
  };
}

/** The share of the supply held by the biggest ten accounts, in percent, from the data source's list of largest accounts (raw amounts as text, biggest first). Null when it cannot be worked out. */
export function top10Percent(largest: { amount?: unknown }[] | null | undefined, supply: bigint | null | undefined): number | null {
  if (!largest || largest.length === 0 || !supply || supply <= 0n) return null;
  let sum = 0n;
  for (const a of largest.slice(0, 10)) {
    try {
      sum += BigInt(String(a.amount ?? "0"));
    } catch {
      return null;
    }
  }
  return Math.min(100, Number((sum * 10_000n) / supply) / 100);
}

/** The words for the Token-2022 extensions that change what holding the token means. The others are not flagged. */
const EXTENSION_FLAGS: Record<string, string> = {
  permanent_delegate: "Permanent delegate: one address can move or burn any holder's tokens.",
  transfer_hook: "Transfer hook: other code runs on every transfer.",
  transfer_fee_config: "Transfer fee: a cut is taken on every transfer.",
  default_account_state: "New token accounts may start frozen.",
  non_transferable: "It cannot be transferred.",
};

export interface ProjectInputs {
  /** The market data's links for it (website, X, Telegram, Discord, GitHub), already https only. */
  links: { label: string; url: string }[];
  asset: HeliusAsset | null;
  account: MintAccount | null;
  /** The program that owns the mint account, when known. */
  owner: string | null;
  largest: { amount?: unknown }[] | null;
  /** RugCheck's report for the token, as it came (JSON), when it could be read. */
  rugcheck?: unknown;
}

/** The signals worth knowing about a token, in plain words, from what is known of it. A signal is not a verdict: the CoTrader says what it means and what it cannot tell. */
export function auditFlags(p: Pick<TokenProject, "mintAuthorityRenounced" | "freezeAuthorityRenounced" | "extensions" | "website" | "twitter" | "telegram" | "discord" | "github" | "top10HolderPercent"> & { insiders?: Insiders | null }): string[] {
  const flags: string[] = [];
  if (p.mintAuthorityRenounced === false) flags.push("Mint authority is not given up: more of it can be created.");
  if (p.freezeAuthorityRenounced === false) flags.push("Freeze authority is set: holder accounts can be frozen.");
  for (const ext of p.extensions) if (EXTENSION_FLAGS[ext]) flags.push(EXTENSION_FLAGS[ext]);
  if (!p.website && !p.twitter && !p.telegram && !p.discord && !p.github) flags.push("No website or social links are listed.");
  if (p.top10HolderPercent !== null && p.top10HolderPercent >= 50) flags.push(`Its ten biggest accounts hold ${Math.round(p.top10HolderPercent)}% of the supply (pools and exchange wallets are counted).`);
  const i = p.insiders;
  if (i && i.networks > 0 && (i.heldPercent === null || i.heldPercent >= 5)) flags.push(`RugCheck found ${i.networks} group${i.networks === 1 ? "" : "s"} of linked wallets (${i.wallets} wallets)${i.heldPercent === null ? "" : `, holding ${Math.round(i.heldPercent)}% of the supply now`}.`);
  if (i && i.flaggedTopHolders > 0) flags.push(`RugCheck flags ${i.flaggedTopHolders} of the biggest holders as insiders, ${Math.round(i.flaggedTopHoldersPercent)}% of the supply together.`);
  return flags;
}

/** The project facts for a token, from what each source gave. A source that gave nothing leaves its facts null; nothing here throws. */
export function buildProject({ links, asset, account, owner, largest, rugcheck }: ProjectInputs): TokenProject {
  const link = (label: string) => links.find((l) => l.label === label)?.url ?? null;
  const github = link("GitHub") ?? links.map((l) => l.url).find((u) => /^https:\/\/(www\.)?github\.com\//i.test(u)) ?? null;
  const info = asset?.token_info;
  const creator = (asset?.creators ?? []).map((c) => c?.address).find((a): a is string => typeof a === "string") ?? null;
  const program = typeof info?.token_program === "string" ? info.token_program : owner;
  const mintAuthority = account ? account.mintAuthority : typeof info?.mint_authority === "string" ? info.mint_authority : null;
  const freezeAuthority = account ? account.freezeAuthority : typeof info?.freeze_authority === "string" ? info.freeze_authority : null;
  // Whether an authority is given up is only known when the mint account (or the provider's copy of it) was read.
  const known = account !== null || (info !== undefined && info !== null && ("mint_authority" in info || "freeze_authority" in info));
  const extensions = Object.keys(asset?.mint_extensions && typeof asset.mint_extensions === "object" ? asset.mint_extensions : {}).slice(0, 12);
  const project: TokenProject = {
    description: cleanText(asset?.content?.metadata?.description, 300),
    website: link("Website"),
    twitter: link("X"),
    telegram: link("Telegram"),
    discord: link("Discord"),
    github,
    metadataUri: webUrl(asset?.content?.json_uri) ?? httpsUrl(asset?.content?.json_uri),
    creatorAddress: creator && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(creator) ? creator : null,
    mintAuthority,
    freezeAuthority,
    mintAuthorityRenounced: known ? mintAuthority === null : null,
    freezeAuthorityRenounced: known ? freezeAuthority === null : null,
    tokenProgram: program === TOKEN_2022_PROGRAM ? "token-2022" : program === TOKEN_PROGRAM ? "token" : null,
    extensions,
    top10HolderPercent: top10Percent(largest, account?.supply ?? (typeof info?.supply === "number" || typeof info?.supply === "string" ? safeBig(info.supply) : null)),
    insiders: null,
    auditFlags: [],
  };
  const supply = account?.supply ?? (typeof info?.supply === "number" || typeof info?.supply === "string" ? safeBig(info.supply) : null);
  project.insiders = parseRugcheck(rugcheck, supply);
  project.auditFlags = auditFlags(project);
  return project;
}

function safeBig(v: number | string): bigint | null {
  try {
    return BigInt(v);
  } catch {
    return null;
  }
}
