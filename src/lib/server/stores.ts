import { createMemoryAgentWalletStore, createSqlAgentWalletStore, type AgentWalletStore } from "../agentWallet/store.ts";
import { createMemoryAutopilotStore, createSqlAutopilotStore, type AutopilotStore } from "../autopilot/store.ts";
import { createMemoryJournalStore, createSqlJournalStore, type JournalStore } from "../journal/store.ts";
import { createMemoryAgentStore, createSqlAgentStore, type AgentStore } from "../agent/store.ts";
import { createMemoryCopyStore, createSqlCopyStore, type CopyStore } from "../copy/store.ts";
import { createMemoryAccountStore, createSqlAccountStore, type AccountStore } from "../accounts/store.ts";
import { createMemoryLedger, type Ledger } from "../credits/ledger.ts";
import { createSqlLedger } from "../credits/sqlLedger.ts";
import { localQuery } from "../db/local.ts";
import { neonQuery } from "../db/query.ts";
import { createMemoryTradingKeyStore, createSqlTradingKeyStore, type TradingKeyStore } from "../perps/agents.ts";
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
  tradingKeys: TradingKeyStore;
  copy: CopyStore;
  journal: JournalStore;
  agentWallets: AgentWalletStore;
  autopilot: AutopilotStore;
}

/**
 * The stores the server uses: on Neon when DATABASE_URL is set; otherwise, in development, on a local Postgres kept in a folder (so nothing is lost when the dev server
 * restarts); otherwise in memory. Built once and kept on `globalThis`, so every route in the process shares the same ones.
 */
export function getStores(): Stores {
  const g = globalThis as { __replayStores?: Stores };
  // A set built before a store was added (the dev server keeps it across edits) is built again.
  if (g.__replayStores?.agentWallets && g.__replayStores.autopilot) return g.__replayStores;
  const query = neonQuery() ?? localQuery();
  return (g.__replayStores = query ? { accounts: createSqlAccountStore(query), ledger: createSqlLedger(query), watches: createSqlWatchStore(query), push: createSqlPushStore(query), agent: createSqlAgentStore(query), pnl: createSqlPnlStore(query), tradingKeys: createSqlTradingKeyStore(query), copy: createSqlCopyStore(query), journal: createSqlJournalStore(query), agentWallets: createSqlAgentWalletStore(query), autopilot: createSqlAutopilotStore(query) } : { accounts: createMemoryAccountStore(), ledger: createMemoryLedger(), watches: createMemoryWatchStore(), push: createMemoryPushStore(), agent: createMemoryAgentStore(), pnl: createMemoryPnlStore(), tradingKeys: createMemoryTradingKeyStore(), copy: createMemoryCopyStore(), journal: createMemoryJournalStore(), agentWallets: createMemoryAgentWalletStore(), autopilot: createMemoryAutopilotStore() });
}
