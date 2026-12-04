import type { Query } from "../db/query.ts";
import { ensureSchema } from "../db/schema.ts";

/**
 * The trading key of each wallet that trades live perps from here, kept under "<account id>:<wallet>" (lowercase). The key is sealed (`agent/secret.ts`) before it is stored,
 * so the database alone gives nothing that can trade. It is `approved` once the wallet has signed Hyperliquid's approval for it; until then it can do nothing on Hyperliquid.
 * The key can place and cancel orders but never withdraw: Hyperliquid only takes a withdrawal signed by the wallet itself.
 */
export interface TradingKey {
  /** The key's own address, as Hyperliquid knows it once approved. */
  address: string;
  /** The private key, sealed. */
  sealed: string;
  approved: boolean;
}

export interface TradingKeyStore {
  get(key: string): Promise<TradingKey | null>;
  /** Keeps a new key, not yet approved, in place of any before it. */
  put(key: string, value: { address: string; sealed: string }): Promise<void>;
  /** Marks the key approved, if it is still the one with this address. True when it was. */
  approve(key: string, address: string): Promise<boolean>;
  /** Forgets the key: Hyperliquid no longer has it approved. */
  drop(key: string): Promise<void>;
}

export const tradingKeyId = (accountId: string, wallet: string) => `${accountId}:${wallet.toLowerCase()}`;

export function createMemoryTradingKeyStore(): TradingKeyStore {
  const rows = new Map<string, TradingKey>();
  return {
    async get(key) {
      const r = rows.get(key);
      return r ? { ...r } : null;
    },
    async put(key, value) {
      rows.set(key, { ...value, approved: false });
    },
    async approve(key, address) {
      const r = rows.get(key);
      if (!r || r.address.toLowerCase() !== address.toLowerCase()) return false;
      r.approved = true;
      return true;
    },
    async drop(key) {
      rows.delete(key);
    },
  };
}

export function createSqlTradingKeyStore(query: Query): TradingKeyStore {
  return {
    async get(key) {
      await ensureSchema(query);
      const [r] = await query(`SELECT address, sealed, approved FROM perp_trading_keys WHERE id = $1`, [key]);
      return r ? { address: String(r.address), sealed: String(r.sealed), approved: r.approved === true } : null;
    },
    async put(key, value) {
      await ensureSchema(query);
      await query(
        `INSERT INTO perp_trading_keys (id, address, sealed, approved) VALUES ($1, $2, $3, false)
         ON CONFLICT (id) DO UPDATE SET address = EXCLUDED.address, sealed = EXCLUDED.sealed, approved = false, updated_at = now()`,
        [key, value.address, value.sealed],
      );
    },
    async approve(key, address) {
      await ensureSchema(query);
      return (await query(`UPDATE perp_trading_keys SET approved = true, updated_at = now() WHERE id = $1 AND lower(address) = lower($2) RETURNING id`, [key, address])).length > 0;
    },
    async drop(key) {
      await ensureSchema(query);
      await query(`DELETE FROM perp_trading_keys WHERE id = $1`, [key]);
    },
  };
}
