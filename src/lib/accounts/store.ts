import { randomUUID } from "node:crypto";
import { randomDisplayName } from "./randomName.ts";
import { ensureSchema } from "../db/schema.ts";
import { isDuplicate, type Query } from "../db/query.ts";
import { NO_PROFILE, type UserProfile } from "./profile.ts";

/**
 * Accounts and the one-time sign-in nonces. An account belongs to a wallet: the first time a wallet signs in its account is made, and every time after that the
 * same one is found. There is a version in memory (local runs without a database, and the tests) and one on Postgres, which keep the same rules.
 */

export interface Account {
  id: string;
  /** The Solana address that signs in. */
  wallet: string;
  email: string | null;
  plan: string;
  /** Seconds since 1970. */
  createdAt: number;
  /** The admin opened every fan favorite to this account. Absent when not. */
  allFavorites?: boolean;
}

/** One line of the admin page's list of users. */
export interface UserRow {
  id: string;
  wallet: string;
  name: string;
  /** Seconds since 1970. */
  createdAt: number;
  allFavorites: boolean;
}
/** The most users listed at once; the rest are found by searching. */
export const USERS_SHOWN = 50;

/** How a Privy login signed in, for display only (never for deciding who someone is). */
export type IdentityProvider = "email" | "google" | "twitter" | "passkey" | "wallet";

export type ClaimResult =
  /** `created` is true when this login was linked to the account just now, false when it already was. */
  | { ok: true; account: Account; created: boolean }
  /** The wallet's account already belongs to another login: it cannot be claimed by a second one. */
  | { ok: false; reason: "wallet-claimed" };

export interface AccountStore {
  /** The wallet's account, made if it has none. The same wallet always gets the same account, however many times and however fast it asks. */
  upsertByWallet(wallet: string): Promise<Account>;
  get(id: string): Promise<Account | null>;
  /**
   * Which account a Privy login (its DID) is: a login already linked returns ITS account, whatever wallet came with this sign-in, so signing out and in returns the
   * same account. A new login is linked to the account of `wallet` (made if it has none), unless that account already belongs to another login.
   */
  resolveOrClaimDid(wallet: string, identity: { did: string; provider: IdentityProvider }): Promise<ClaimResult>;
  /**
   * Records that a sign-in nonce was used, until `expiresAt` (seconds). True the first time, false if it was already used: a signed message works once.
   */
  consumeNonce(nonce: string, expiresAt: number): Promise<boolean>;
  /** How the person is known (the name and picture they chose), or none chosen. */
  getProfile(accountId: string): Promise<UserProfile>;
  /** Saves how the person is known. */
  setProfile(accountId: string, profile: UserProfile): Promise<void>;
  /** How the account's login signed in (email, google, ...), or null when it signs in with a wallet extension. For display and wording only. */
  loginOf(accountId: string): Promise<IdentityProvider | null>;
  /** The Privy login (its DID) that owns the account, or null when it signs in with a wallet extension. */
  didOf(accountId: string): Promise<string | null>;
  /**
   * Deletes the account and everything kept for it: its watches and alerts, CoTraders and chats, push subscriptions, follows, trading keys, pictures, credit entries and
   * the link to its login. The wallet is freed, so signing in again makes a new, empty account. On Postgres it runs one statement per table, accounts last, so a
   * failure part way is finished by asking again. (The in-memory version only holds accounts and logins; the other in-memory stores keep nothing past the process.)
   */
  deleteAccount(accountId: string): Promise<void>;
  /** For the admin page: accounts whose wallet or name holds `search` (all of them when empty), those with every favorite open first, then newest, at most USERS_SHOWN. */
  listUsers(search: string): Promise<UserRow[]>;
  /** Opens every fan favorite to the account, or closes them again. False when there is no such account. */
  setAllFavorites(accountId: string, on: boolean): Promise<boolean>;
}

export function createMemoryAccountStore(now: () => number = () => Math.floor(Date.now() / 1000)): AccountStore {
  const byId = new Map<string, Account>();
  const byWallet = new Map<string, Account>();
  const nonces = new Map<string, number>();
  const didToAccount = new Map<string, string>();
  const accountToDid = new Map<string, string>();
  const providerOfAccount = new Map<string, IdentityProvider>();
  const profiles = new Map<string, UserProfile>();
  const store: AccountStore = {
    async didOf(accountId) {
      return accountToDid.get(accountId) ?? null;
    },
    async deleteAccount(accountId) {
      const account = byId.get(accountId);
      if (account) byWallet.delete(account.wallet);
      byId.delete(accountId);
      profiles.delete(accountId);
      providerOfAccount.delete(accountId);
      const did = accountToDid.get(accountId);
      if (did) didToAccount.delete(did);
      accountToDid.delete(accountId);
    },
    async listUsers(search) {
      const q = search.toLowerCase();
      return [...byId.values()]
        .map((a) => ({ id: a.id, wallet: a.wallet, name: profiles.get(a.id)?.displayName ?? "", createdAt: a.createdAt, allFavorites: a.allFavorites === true }))
        .filter((u) => u.wallet.toLowerCase().includes(q) || u.name.toLowerCase().includes(q))
        .sort((a, b) => Number(b.allFavorites) - Number(a.allFavorites) || b.createdAt - a.createdAt)
        .slice(0, USERS_SHOWN);
    },
    async setAllFavorites(accountId, on) {
      const a = byId.get(accountId);
      if (!a) return false;
      if (on) a.allFavorites = true;
      else delete a.allFavorites;
      return true;
    },
    async getProfile(accountId) {
      return { ...(profiles.get(accountId) ?? NO_PROFILE) };
    },
    async setProfile(accountId, profile) {
      profiles.set(accountId, { ...profile });
    },
    async upsertByWallet(wallet) {
      const had = byWallet.get(wallet);
      if (had) return { ...had };
      const account: Account = { id: `acct_${randomUUID()}`, wallet, email: null, plan: "free", createdAt: now() };
      byId.set(account.id, account);
      byWallet.set(wallet, account);
      profiles.set(account.id, { displayName: randomDisplayName(), avatar: "" });
      return { ...account };
    },
    async get(id) {
      const a = byId.get(id);
      return a ? { ...a } : null;
    },
    async loginOf(accountId) {
      return providerOfAccount.get(accountId) ?? null;
    },
    async consumeNonce(nonce, expiresAt) {
      for (const [n, until] of nonces) if (until < now()) nonces.delete(n); // used nonces are kept only until they would have expired anyway
      if (nonces.has(nonce)) return false;
      nonces.set(nonce, expiresAt);
      return true;
    },
    async resolveOrClaimDid(wallet, identity) {
      const linkedAccount = () => {
        const id = didToAccount.get(identity.did);
        return id ? { ...byId.get(id)! } : null;
      };
      const linked = linkedAccount();
      if (linked) return { ok: true, account: linked, created: false };
      const account = await store.upsertByWallet(wallet);
      // Another request for the same login may have linked it while this one waited: that is the same login, not another one.
      const raced = linkedAccount();
      if (raced) return { ok: true, account: raced, created: false };
      if (accountToDid.has(account.id)) return { ok: false, reason: "wallet-claimed" };
      didToAccount.set(identity.did, account.id);
      accountToDid.set(account.id, identity.did);
      providerOfAccount.set(account.id, identity.provider);
      return { ok: true, account, created: true };
    },
  };
  return store;
}

const seconds = (at: unknown): number => Math.floor((at instanceof Date ? at : new Date(String(at))).getTime() / 1000);
const toAccount = (r: Record<string, unknown>): Account => ({ id: String(r.id), wallet: String(r.wallet), email: r.email === null || r.email === undefined ? null : String(r.email), plan: String(r.plan), createdAt: seconds(r.created_at), ...(r.all_favorites === true ? { allFavorites: true } : {}) });

export function createSqlAccountStore(query: Query): AccountStore {
  const store: AccountStore = {
    async didOf(accountId) {
      await ensureSchema(query);
      const rows = await query(`SELECT did FROM identities WHERE account_id = $1`, [accountId]);
      return rows.length ? String(rows[0].did) : null;
    },
    async deleteAccount(accountId) {
      await ensureSchema(query);
      // Children before parents: the foreign keys to accounts and to watches and CoTraders would refuse the other way round. Keys of other kinds are named "<account id>:..." or "strike:<account id>".
      const own = [
        `DELETE FROM alerts WHERE account_id = $1`,
        `DELETE FROM agent_messages WHERE account_id = $1`,
        `DELETE FROM watched_wallets WHERE account_id = $1`,
        `DELETE FROM agents WHERE account_id = $1`,
        `DELETE FROM agent_providers WHERE account_id = $1`,
        `DELETE FROM agent_usage WHERE account_id = $1`,
        `DELETE FROM push_subscriptions WHERE account_id = $1`,
        `DELETE FROM pnl_backgrounds WHERE account_id = $1`,
        `DELETE FROM copy_events WHERE account_id = $1`,
        `DELETE FROM copy_subs WHERE account_id = $1`,
        `DELETE FROM copy_demo WHERE account_id = $1`,
        `DELETE FROM journal_entries WHERE account_id = $1`,
        `DELETE FROM agent_trades WHERE account_id = $1`,
        `DELETE FROM agent_wallets WHERE account_id = $1`,
        `DELETE FROM paper_perps WHERE account_id = $1 OR starts_with(account_id, $1 || ':')`,
        `DELETE FROM perp_trading_keys WHERE starts_with(id, $1 || ':') OR id IN ('strike:' || $1, 'strike-testnet:' || $1)`,
        `DELETE FROM credit_entries WHERE account_id = $1`,
        `DELETE FROM identities WHERE account_id = $1`,
        `DELETE FROM accounts WHERE id = $1`,
      ];
      for (const text of own) await query(text, [accountId]);
    },
    async listUsers(search) {
      await ensureSchema(query);
      const rows = await query(
        `SELECT id, wallet, display_name, created_at, all_favorites FROM accounts
         WHERE $1 = '' OR position(lower($1) in lower(wallet)) > 0 OR position(lower($1) in lower(display_name)) > 0
         ORDER BY all_favorites DESC, created_at DESC LIMIT ${USERS_SHOWN}`,
        [search],
      );
      return rows.map((r) => ({ id: String(r.id), wallet: String(r.wallet), name: String(r.display_name), createdAt: seconds(r.created_at), allFavorites: r.all_favorites === true }));
    },
    async setAllFavorites(accountId, on) {
      await ensureSchema(query);
      return (await query(`UPDATE accounts SET all_favorites = $2 WHERE id = $1 RETURNING id`, [accountId, on])).length > 0;
    },
    async getProfile(accountId) {
      await ensureSchema(query);
      const rows = await query(`SELECT display_name, avatar FROM accounts WHERE id = $1`, [accountId]);
      return rows.length ? { displayName: String(rows[0].display_name), avatar: String(rows[0].avatar) } : { ...NO_PROFILE };
    },
    async setProfile(accountId, profile) {
      await ensureSchema(query);
      await query(`UPDATE accounts SET display_name = $2, avatar = $3 WHERE id = $1`, [accountId, profile.displayName, profile.avatar]);
    },
    async upsertByWallet(wallet) {
      await ensureSchema(query);
      // A no-op update, so the row comes back whether it was just made or already there. A new account starts with a random display name; one that was already there keeps its own.
      const rows = await query(
        `INSERT INTO accounts (id, wallet, display_name) VALUES ($1, $2, $3)
         ON CONFLICT (wallet) DO UPDATE SET wallet = EXCLUDED.wallet
         RETURNING id, wallet, email, plan, created_at, all_favorites`,
        [`acct_${randomUUID()}`, wallet, randomDisplayName()],
      );
      return toAccount(rows[0]);
    },
    async get(id) {
      await ensureSchema(query);
      const rows = await query(`SELECT id, wallet, email, plan, created_at, all_favorites FROM accounts WHERE id = $1`, [id]);
      return rows.length ? toAccount(rows[0]) : null;
    },
    async loginOf(accountId) {
      await ensureSchema(query);
      const rows = await query(`SELECT provider FROM identities WHERE account_id = $1`, [accountId]);
      return rows.length ? (String(rows[0].provider) as IdentityProvider) : null;
    },
    async consumeNonce(nonce, expiresAt) {
      await ensureSchema(query);
      await query(`DELETE FROM auth_nonces WHERE expires_at < now()`);
      const rows = await query(`INSERT INTO auth_nonces (nonce, expires_at) VALUES ($1, to_timestamp($2)) ON CONFLICT (nonce) DO NOTHING RETURNING nonce`, [nonce, expiresAt]);
      return rows.length > 0;
    },
    async resolveOrClaimDid(wallet, identity) {
      await ensureSchema(query);
      const linkedTo = async () => (await query(`SELECT a.id, a.wallet, a.email, a.plan, a.created_at, a.all_favorites FROM identities i JOIN accounts a ON a.id = i.account_id WHERE i.did = $1`, [identity.did]))[0];
      const linked = await linkedTo();
      if (linked) return { ok: true, account: toAccount(linked), created: false };
      const account = await store.upsertByWallet(wallet);
      try {
        await query(`INSERT INTO identities (did, account_id, provider) VALUES ($1, $2, $3)`, [identity.did, account.id, identity.provider]);
      } catch (e) {
        if (!isDuplicate(e)) throw e;
        // Either this login was linked a moment ago by another request (answer with its account), or the wallet's account belongs to another login.
        const raced = await linkedTo();
        return raced ? { ok: true, account: toAccount(raced), created: false } : { ok: false, reason: "wallet-claimed" };
      }
      return { ok: true, account, created: true };
    },
  };
  return store;
}
