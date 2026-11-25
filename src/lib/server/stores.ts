import { createMemoryAccountStore, createSqlAccountStore, type AccountStore } from "../accounts/store.ts";
import { createMemoryLedger, type Ledger } from "../credits/ledger.ts";
import { createSqlLedger } from "../credits/sqlLedger.ts";
import { neonQuery } from "../db/query.ts";
import { createMemoryPushStore, createSqlPushStore, type PushStore } from "../push/store.ts";
import { createMemoryWatchStore, createSqlWatchStore, type WatchStore } from "../watch/store.ts";

export interface Stores {
  accounts: AccountStore;
  ledger: Ledger;
  watches: WatchStore;
  push: PushStore;
}

/**
 * The stores the server uses: on Neon when DATABASE_URL is set, otherwise in memory (everything is lost when the server restarts, which is fine for trying it out
 * locally and wrong for anything real). Built once and kept on `globalThis`, so every route in the process shares the same ones.
 */
export function getStores(): Stores {
  const g = globalThis as { __replayStores?: Stores };
  if (g.__replayStores) return g.__replayStores;
  const query = neonQuery();
  return (g.__replayStores = query ? { accounts: createSqlAccountStore(query), ledger: createSqlLedger(query), watches: createSqlWatchStore(query), push: createSqlPushStore(query) } : { accounts: createMemoryAccountStore(), ledger: createMemoryLedger(), watches: createMemoryWatchStore(), push: createMemoryPushStore() });
}
