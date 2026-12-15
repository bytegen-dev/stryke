import type { Query } from "./query.ts";

/**
 * The tables behind accounts, sign-in and credits, as statements that are safe to run again (`IF NOT EXISTS`). They are run once per server instance before the
 * first query (see `ensureSchema`); a migration tool comes when the tables need to change.
 *
 * Rules the code relies on (see src/lib/credits/ledger.ts):
 *   - credit_entries is only ever added to: an entry is never updated or deleted (except when the whole account is deleted at its owner's request), and an account's balance is the sum of its entries.
 *   - accounts.balance is that sum kept up to date in the same statement that writes the entry, so a spend checks the balance and takes the credits as one step
 *     (two at once cannot both pass), and it can never go below zero.
 *   - idem_key is unique per account, so a retried request cannot charge twice.
 *   - A hold is closed once: at most one 'settle' or 'release' entry for a hold_id.
 */
export const SCHEMA: string[] = [
  `CREATE TABLE IF NOT EXISTS accounts (
    id          text PRIMARY KEY,
    -- Signing in is by wallet: the Solana address that signed the sign-in message.
    wallet      text NOT NULL UNIQUE,
    -- Optional, for receipts.
    email       text,
    plan        text NOT NULL DEFAULT 'free',
    -- Credits, whole numbers: the sum of the account's credit_entries.
    balance     integer NOT NULL DEFAULT 0 CHECK (balance >= 0),
    created_at  timestamptz NOT NULL DEFAULT now()
  )`,
  // How the person is known: the name they chose to be called (the CoTraders use it) and their picture. Empty means none chosen: the wallet's short address and its generated picture.
  `ALTER TABLE accounts ADD COLUMN IF NOT EXISTS display_name text NOT NULL DEFAULT ''`,
  `ALTER TABLE accounts ADD COLUMN IF NOT EXISTS avatar text NOT NULL DEFAULT ''`,
  // Set from the admin page: every fan favorite CoTrader is open to this account.
  `ALTER TABLE accounts ADD COLUMN IF NOT EXISTS all_favorites boolean NOT NULL DEFAULT false`,
  // Keys and settings the whole app uses, set from the admin page (sealed with AGENT_KEY_SECRET): they win over the same names in the environment.
  `CREATE TABLE IF NOT EXISTS app_settings (
    name        text PRIMARY KEY,
    value_enc   text NOT NULL,
    updated_at  timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS credit_entries (
    id          bigserial PRIMARY KEY,
    account_id  text NOT NULL REFERENCES accounts (id),
    -- Positive adds credits, negative takes them. Zero only closes a hold that was used in full.
    amount      integer NOT NULL,
    kind        text NOT NULL CHECK (kind IN ('grant', 'spend', 'hold', 'settle', 'release', 'refund')),
    reason      text NOT NULL,
    hold_id     text,
    idem_key    text,
    created_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (account_id, idem_key),
    CHECK (amount <> 0 OR kind IN ('settle', 'release'))
  )`,
  `CREATE INDEX IF NOT EXISTS credit_entries_account_idx ON credit_entries (account_id, id)`,
  `CREATE INDEX IF NOT EXISTS credit_entries_hold_idx ON credit_entries (hold_id) WHERE hold_id IS NOT NULL`,
  `CREATE UNIQUE INDEX IF NOT EXISTS credit_entries_hold_closed_idx ON credit_entries (hold_id) WHERE kind IN ('settle', 'release')`,
  // Which Privy login (its DID: "did:privy:...") owns which account. One login, one account, for good: signing in again returns the same account even if the login's
  // wallet were ever different, and one account belongs to at most one login (UNIQUE account_id).
  `CREATE TABLE IF NOT EXISTS identities (
    did         text PRIMARY KEY,
    account_id  text NOT NULL UNIQUE REFERENCES accounts (id),
    provider    text NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now()
  )`,
  // A wallet an account has asked the CoTrader to watch, with its rules, what was read from the chain, and what the engine remembers between checks.
  `CREATE TABLE IF NOT EXISTS watched_wallets (
    id            text PRIMARY KEY,
    account_id    text NOT NULL REFERENCES accounts (id),
    -- The chain the wallet is watched on. One watch is one (chain, address) pair.
    chain         text NOT NULL DEFAULT 'solana',
    wallet        text NOT NULL,
    unit          text NOT NULL DEFAULT 'SOL',
    rules         jsonb NOT NULL,
    -- The trades and transfers in read so far, and the newest transaction seen (a later check reads only what is newer).
    state         jsonb,
    -- What the rule engine has already told the person (see src/lib/cotrader/rules.ts).
    memory        jsonb NOT NULL,
    -- The positions as of the last check, for showing without checking again.
    view          jsonb NOT NULL DEFAULT '[]'::jsonb,
    result_today  double precision NOT NULL DEFAULT 0,
    -- The person's time zone as minutes ahead of UTC, so a check that runs with the page closed ends "today" at their midnight too.
    utc_offset    integer NOT NULL DEFAULT 0,
    created_at    timestamptz NOT NULL DEFAULT now(),
    UNIQUE (account_id, chain, wallet)
  )`,
  `ALTER TABLE watched_wallets ADD COLUMN IF NOT EXISTS chain text NOT NULL DEFAULT 'solana'`,
  // The earliest table keyed a watch by (account, wallet) alone; one watch is now one (account, chain, wallet), so that constraint is replaced.
  `ALTER TABLE watched_wallets DROP CONSTRAINT IF EXISTS watched_wallets_account_id_wallet_key`,
  `CREATE UNIQUE INDEX IF NOT EXISTS watched_wallets_account_chain_wallet_idx ON watched_wallets (account_id, chain, wallet)`,
  `ALTER TABLE watched_wallets ADD COLUMN IF NOT EXISTS utc_offset integer NOT NULL DEFAULT 0`,
  `ALTER TABLE watched_wallets ADD COLUMN IF NOT EXISTS name text NOT NULL DEFAULT ''`,
  // The alerts the rules have raised. `key` is unique per account, so the same alert can never be stored twice.
  `CREATE TABLE IF NOT EXISTS alerts (
    id          bigserial PRIMARY KEY,
    account_id  text NOT NULL REFERENCES accounts (id),
    watch_id    text NOT NULL REFERENCES watched_wallets (id) ON DELETE CASCADE,
    key         text NOT NULL,
    kind        text NOT NULL,
    severity    text NOT NULL,
    title       text NOT NULL,
    body        text NOT NULL,
    mint        text,
    at          bigint NOT NULL,
    read        boolean NOT NULL DEFAULT false,
    UNIQUE (account_id, key)
  )`,
  `CREATE INDEX IF NOT EXISTS alerts_account_idx ON alerts (account_id, id DESC)`,
  // The browsers and phones an account has allowed to receive push notifications. The endpoint is the push service's address for one browser, and it is unique:
  // the same browser signing in as another account moves to that account.
  `CREATE TABLE IF NOT EXISTS push_subscriptions (
    id          bigserial PRIMARY KEY,
    account_id  text NOT NULL REFERENCES accounts (id),
    endpoint    text NOT NULL UNIQUE,
    p256dh      text NOT NULL,
    auth        text NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS push_subscriptions_account_idx ON push_subscriptions (account_id)`,
  // The pictures, GIFs and short videos a person has put behind their P&L cards. The newest one used is the one that comes up first.
  `CREATE TABLE IF NOT EXISTS pnl_backgrounds (
    id           text PRIMARY KEY,
    account_id   text NOT NULL REFERENCES accounts (id),
    name         text NOT NULL,
    mime         text NOT NULL,
    size         integer NOT NULL,
    data         bytea NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    last_used_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS pnl_backgrounds_account_idx ON pnl_backgrounds (account_id, last_used_at DESC)`,
  // The CoTraders a person has made (several are allowed): each has a name, a tone, a note on how they like to be spoken to, and a picture.
  `CREATE TABLE IF NOT EXISTS agents (
    id          text PRIMARY KEY,
    account_id  text NOT NULL REFERENCES accounts (id),
    name        text NOT NULL,
    tone        text NOT NULL,
    personality text NOT NULL DEFAULT '',
    logo        text NOT NULL DEFAULT '',
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
  )`,
  `ALTER TABLE agents ADD COLUMN IF NOT EXISTS is_default boolean NOT NULL DEFAULT false`,
  `ALTER TABLE agents ADD COLUMN IF NOT EXISTS asleep boolean NOT NULL DEFAULT false`,
  // The model a CoTrader answers with; empty means the account's chat connection decides.
  `ALTER TABLE agents ADD COLUMN IF NOT EXISTS model text NOT NULL DEFAULT ''`,
  `CREATE INDEX IF NOT EXISTS agents_account_idx ON agents (account_id, created_at)`,
  // What the person and each CoTrader have said to one another, kept so a conversation is still there after a reload. Gone with the CoTrader.
  `CREATE TABLE IF NOT EXISTS agent_messages (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    account_id  text NOT NULL REFERENCES accounts (id),
    agent_id    text NOT NULL REFERENCES agents (id) ON DELETE CASCADE,
    role        text NOT NULL,
    content     text NOT NULL,
    looked      text NOT NULL DEFAULT '[]',
    reply_to    text,
    created_at  timestamptz NOT NULL DEFAULT now()
  )`,
  // The paper trades a CoTrader suggested in an answer (JSON), so the cards to review them are still there after a reload.
  `ALTER TABLE agent_messages ADD COLUMN IF NOT EXISTS proposals text NOT NULL DEFAULT '[]'`,
  // How each of those suggestions ended (JSON, one place for each): placed, or its review closed without placing it.
  `ALTER TABLE agent_messages ADD COLUMN IF NOT EXISTS results text NOT NULL DEFAULT '[]'`,
  `CREATE INDEX IF NOT EXISTS agent_messages_chat_idx ON agent_messages (account_id, agent_id, id)`,
  // The earlier one-per-account table, if this database has it: its rows become agents once, and the table goes, so a deleted agent is never brought back.
  `DO $$ BEGIN
    IF to_regclass('agent_profiles') IS NOT NULL THEN
      INSERT INTO agents (id, account_id, name, tone, personality, logo, created_at, updated_at)
        SELECT account_id, account_id, name, tone, personality, 'seed:' || left(regexp_replace(account_id, '[^A-Za-z0-9]', '', 'g'), 12), updated_at, updated_at FROM agent_profiles
        ON CONFLICT (id) DO NOTHING;
      DROP TABLE agent_profiles;
    END IF;
  END $$`,
  // An account with CoTraders always has a default: where it has none (the rows just moved over), the oldest becomes it.
  `UPDATE agents a SET is_default = true
     WHERE NOT EXISTS (SELECT 1 FROM agents d WHERE d.account_id = a.account_id AND d.is_default)
       AND a.id = (SELECT x.id FROM agents x WHERE x.account_id = a.account_id ORDER BY x.created_at, x.id LIMIT 1)`,
  // One name per account, held by the database itself, so two requests arriving together cannot both make it. Any pair that already exists is told apart first (the
  // newer one gets the end of its id), or the rule could not be made.
  `UPDATE agents a SET name = rtrim(left(a.name, 19)) || ' ' || right(a.id, 4)
     WHERE EXISTS (SELECT 1 FROM agents b WHERE b.account_id = a.account_id AND lower(b.name) = lower(a.name) AND (b.created_at, b.id) < (a.created_at, a.id))`,
  `CREATE UNIQUE INDEX IF NOT EXISTS agents_account_name_key ON agents (account_id, lower(name))`,
  // A person's own model account for the chat (their key is kept sealed): where the chat goes instead of the shared free model.
  `CREATE TABLE IF NOT EXISTS agent_providers (
    account_id  text PRIMARY KEY REFERENCES accounts (id),
    kind        text NOT NULL,
    key_enc     text NOT NULL,
    base_url    text NOT NULL,
    model       text NOT NULL,
    updated_at  timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS agent_usage (
    account_id  text NOT NULL REFERENCES accounts (id),
    day         text NOT NULL,
    messages    integer NOT NULL DEFAULT 0,
    PRIMARY KEY (account_id, day)
  )`,
  // Paper perps: each account's practice account (lib/perps/paper.ts) as JSON. version goes up on each change, so two changes at once cannot overwrite each other;
  // open_positions lets the scheduler find the accounts that have something to settle.
  `CREATE TABLE IF NOT EXISTS paper_perps (
    account_id      text PRIMARY KEY,
    state           text NOT NULL,
    version         integer NOT NULL DEFAULT 1,
    open_positions  integer NOT NULL DEFAULT 0,
    updated_at      timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS paper_perps_open_idx ON paper_perps (updated_at) WHERE open_positions > 0`,
  // A paper perps account now belongs to one EVM wallet of an account's, kept under "<account id>:<wallet>", so the key no longer names an account row alone.
  `ALTER TABLE paper_perps DROP CONSTRAINT IF EXISTS paper_perps_account_id_fkey`,
  // Live perps: the trading key each wallet approved on Hyperliquid (lib/perps/agents.ts), sealed. It can trade for the wallet but never withdraw.
  `CREATE TABLE IF NOT EXISTS perp_trading_keys (
    id          text PRIMARY KEY,
    address     text NOT NULL,
    sealed      text NOT NULL,
    approved    boolean NOT NULL DEFAULT false,
    updated_at  timestamptz NOT NULL DEFAULT now()
  )`,
  // Copy trading: who each account follows, what each followed fill came to, and the practice account kept here for demo copies (state is the paper perps account as JSON).
  `CREATE TABLE IF NOT EXISTS copy_subs (
    id          text PRIMARY KEY,
    account_id  text NOT NULL,
    mode        text NOT NULL,
    wallet      text NOT NULL DEFAULT '',
    lead        text NOT NULL,
    lead_name   text NOT NULL DEFAULT '',
    settings    text NOT NULL,
    confirm     boolean NOT NULL DEFAULT false,
    status      text NOT NULL DEFAULT 'active',
    cursor_ms   bigint NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    stopped_at  timestamptz
  )`,
  `ALTER TABLE copy_subs ADD COLUMN IF NOT EXISTS notify boolean NOT NULL DEFAULT true`,
  `CREATE INDEX IF NOT EXISTS copy_subs_account_idx ON copy_subs (account_id)`,
  `CREATE INDEX IF NOT EXISTS copy_subs_active_idx ON copy_subs (status) WHERE status = 'active'`,
  `CREATE TABLE IF NOT EXISTS copy_events (
    id          text PRIMARY KEY,
    sub_id      text NOT NULL,
    account_id  text NOT NULL,
    key         text NOT NULL,
    market      text NOT NULL,
    side        text NOT NULL,
    dir         text NOT NULL,
    px          double precision NOT NULL,
    orders      text NOT NULL,
    status      text NOT NULL,
    note        text NOT NULL DEFAULT '',
    created_at  timestamptz NOT NULL DEFAULT now(),
    resolved_at timestamptz,
    UNIQUE (sub_id, key)
  )`,
  `CREATE INDEX IF NOT EXISTS copy_events_account_idx ON copy_events (account_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS copy_demo (
    account_id  text PRIMARY KEY,
    state       text NOT NULL,
    updated_at  timestamptz NOT NULL DEFAULT now()
  )`,
  // A CoTrader's own wallet and what was done from it. One row per CoTrader; one pending trade at a time.
  `CREATE TABLE IF NOT EXISTS agent_wallets (
    account_id    text NOT NULL REFERENCES accounts (id),
    agent_id      text NOT NULL,
    wallet_id     text NOT NULL,
    address       text NOT NULL,
    max_order_usd double precision NOT NULL,
    max_day_usd   double precision NOT NULL,
    stopped       boolean NOT NULL DEFAULT false,
    created_at    bigint NOT NULL,
    PRIMARY KEY (account_id, agent_id)
  )`,
  `CREATE TABLE IF NOT EXISTS agent_trades (
    id          text PRIMARY KEY,
    account_id  text NOT NULL REFERENCES accounts (id),
    agent_id    text NOT NULL,
    at          bigint NOT NULL,
    kind        text NOT NULL,
    mint        text NOT NULL,
    symbol      text NOT NULL,
    usd         double precision NOT NULL,
    tokens      double precision NOT NULL DEFAULT 0,
    signature   text,
    status      text NOT NULL,
    fee_sol     double precision,
    impact_pct  double precision,
    error       text
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS agent_trades_pending_idx ON agent_trades (agent_id) WHERE status = 'pending'`,
  `CREATE INDEX IF NOT EXISTS agent_trades_agent_idx ON agent_trades (account_id, agent_id, at DESC)`,
  // The journal: each trade a CoTrader suggested, what the person did with it, and how it scored later. `settled` is true once every horizon has a score.
  `CREATE TABLE IF NOT EXISTS journal_entries (
    id          text PRIMARY KEY,
    account_id  text NOT NULL REFERENCES accounts (id),
    agent_id    text NOT NULL,
    kind        text NOT NULL,
    subject     text NOT NULL,
    chain       text,
    symbol      text NOT NULL,
    direction   smallint NOT NULL,
    action      text NOT NULL,
    summary     text NOT NULL,
    size_usd    double precision,
    leverage    double precision,
    reason      text NOT NULL DEFAULT '',
    status      text NOT NULL DEFAULT 'pending',
    pkey        text NOT NULL,
    entry_price double precision,
    scores      text NOT NULL DEFAULT '[]',
    settled     boolean NOT NULL DEFAULT false,
    created_at  timestamptz NOT NULL DEFAULT now()
  )`,
  `ALTER TABLE journal_entries ADD COLUMN IF NOT EXISTS informed boolean NOT NULL DEFAULT false`,
  `ALTER TABLE journal_entries ADD COLUMN IF NOT EXISTS looked text NOT NULL DEFAULT '[]'`,
  `CREATE INDEX IF NOT EXISTS journal_entries_account_idx ON journal_entries (account_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS journal_entries_open_idx ON journal_entries (created_at) WHERE settled = false`,
  // Autopilot: one run for each account (the practice account that trades toward a goal), kept as text. `status` is also a column so the scheduler can find the live ones.
  `CREATE TABLE IF NOT EXISTS autopilots (
    account_id  text PRIMARY KEY REFERENCES accounts (id),
    status      text NOT NULL,
    state       text NOT NULL,
    updated_at  timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS autopilots_live_idx ON autopilots (updated_at) WHERE status IN ('running', 'paused')`,
  // Who is working on an account's run now: a lease, so two servers, or a run and a Stop, never act on it at once.
  `CREATE TABLE IF NOT EXISTS autopilot_locks (
    account_id  text PRIMARY KEY,
    until       bigint NOT NULL
  )`,
  // Sign-in messages carry a nonce that works once: it is recorded here when used, until it would have expired anyway.
  `CREATE TABLE IF NOT EXISTS auth_nonces (
    nonce       text PRIMARY KEY,
    expires_at  timestamptz NOT NULL
  )`,
];

const ready = new WeakMap<Query, Promise<void>>();

/** Makes sure the tables exist, once for each connection. A failure is not remembered, so the next call tries again. */
export function ensureSchema(query: Query): Promise<void> {
  let p = ready.get(query);
  if (!p) {
    p = (async () => {
      for (const statement of SCHEMA) await query(statement);
    })().catch((e) => {
      ready.delete(query);
      throw e;
    });
    ready.set(query, p);
  }
  return p;
}
