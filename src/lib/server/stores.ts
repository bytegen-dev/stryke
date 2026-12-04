import { createMemoryAgentStore, createSqlAgentStore, type AgentStore } from "../agent/store.ts";
import { createMemoryAccountStore, createSqlAccountStore, type AccountStore } from "../accounts/store.ts";
import { createMemoryLedger, type Ledger } from "../credits/ledger.ts";
import { createSqlLedger } from "../credits/sqlLedger.ts";
import { localQuery } from "../db/local.ts";
import { neonQuery } from "../db/query.ts";
import { createMemoryTradingKeyStore, createSqlTradingKeyStore, type TradingKeyStore } from "../perps/agents.ts";
import { createMemoryPaperPerpsStore, createSqlPaperPerpsStore, type PaperPerpsStore } from "../perps/store.ts";
import { createMemoryPnlStore, createSqlPnlStore, type PnlStore } from "../pnl/store.ts";
import { createMemoryPushStore, createSqlPushStore, type PushStore } from "../push/store.ts";
import { createMemoryWatchStore, createSqlWatchStore, type WatchStore } from "../watch/store.ts";

export interface Stores {
  accounts: AccountStore;
  ledger: Ledger;
  watches: WatchStore;
  push: PushStore;
  agent: AgentStore;
  pnl: PnlStore;
  paperPerps: PaperPerpsStore;
  tradingKeys: TradingKeyStore;
}

/**
 * The stores the server uses: on Neon when DATABASE_URL is set; otherwise, in development, on a local Postgres kept in a folder (so nothing is lost when the dev server
 * restarts); otherwise in memory. Built once and kept on `globalThis`, so every route in the process shares the same ones.
 */
export function getStores(): Stores {
  const g = globalThis as { __replayStores?: Stores };
  // A set built before a store was added (the dev server keeps it across edits) is built again.
  if (g.__replayStores?.tradingKeys) return g.__replayStores;
  const query = neonQuery() ?? localQuery();
  return (g.__replayStores = query ? { accounts: createSqlAccountStore(query), ledger: createSqlLedger(query), watches: createSqlWatchStore(query), push: createSqlPushStore(query), agent: createSqlAgentStore(query), pnl: createSqlPnlStore(query), paperPerps: createSqlPaperPerpsStore(query), tradingKeys: createSqlTradingKeyStore(query) } : { accounts: createMemoryAccountStore(), ledger: createMemoryLedger(), watches: createMemoryWatchStore(), push: createMemoryPushStore(), agent: createMemoryAgentStore(), pnl: createMemoryPnlStore(), paperPerps: createMemoryPaperPerpsStore(), tradingKeys: createMemoryTradingKeyStore() });
}
