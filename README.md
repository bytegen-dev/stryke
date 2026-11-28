# Replay CoTrader

Replay CoTrader watches a Solana wallet against its owner's own rules and tells them when one is met. It reads the wallet, works out what it holds and what each position cost, and sends an alert when a position or the day crosses a line the owner set. A CoTrader can also act for you — change your rules, add or remove wallets, send funds and trade — but only within the scope you give it and only after you confirm each action in a box. Autonomous trading (acting with no prompt) is off by default.

It is the app side of [Replay](https://replay.money), which looks back at past trades, and it runs at [app.replay.money](https://app.replay.money). The two projects share their documentation: [replay.money/docs/cotrader](https://replay.money/docs/cotrader).

> You can't change the past. You can learn from it.

## What is in it

| Screen | Address | What it does |
| --- | --- | --- |
| Overview | `/dashboard` | Portfolio, P&L over 24 hours, 7 days or 30 days, open positions, latest alerts. |
| Wallets | `/wallets` | The wallets being watched: add, name, hide, search, sort and filter them, set the rules for each, and send funds from a Solana wallet. |
| Trades | `/trades` | Open positions and trade history as tables, with token names, entry price and market cap, and links to trade sites. |
| Alerts | `/alerts` | Every alert the rules have raised. |
| Agents | `/agents` | Create up to five CoTraders: give each a name and a picture (a generated avatar, or your own), choose how it speaks, set what it may do, change or delete it, and chat with it. It can look at your wallets, positions, trades and alerts, and — within its scope and after you confirm — change your rules, add or remove wallets, send funds and trade. |
| Call scorecard | `/calls` | Upload a Telegram chat export and see how each token called in it turned out, and who calls well. |
| Token | `/token/<mint>` | Chart (DexScreener), details, and links to Axiom, GMGN and Pump.fun. |
| Settings | `/settings` | Theme, main and second currency, hide balances, pop-ups and sound, notifications. |
| Search | `Cmd+K` / `Ctrl+K` | Every screen, setting and rule, your wallets and tokens, and any Solana token. |

Also: a Recap link on each wallet that opens [Replay's recap](https://replay.money/recap) for it, and a Connections screen that lists what is planned.

### Rules

Each wallet has its own rules. Every rule fires once for a position or a day, never repeatedly.

- **Stop alert**: a token is down a set percentage from what was put in.
- **Give-back alert**: a token falls a set percentage from its best profit.
- **Trim plan**: a token reaches a gain, and how much of it was planned to be sold.
- **Daily profit target** and **daily loss limit**: the day's result reaches a set amount.

## How it works

### Signing in

Email or Google through [Privy](https://privy.io) (which gives the person an embedded Solana wallet), or a wallet extension through the Wallet Standard. Both end in the same kind of account.

- A Privy login needs **two proofs**: an access token the server verifies, and a signature from the embedded wallet over a challenge the server issued.
- A wallet signs a short message that names the site, the wallet and a nonce. It expires in five minutes and works once. The server checks the ed25519 signature. Signing sends no transaction and costs nothing.
- Sessions are a signed, `HttpOnly` cookie that lasts 30 days.
- A message made for watching a wallet cannot be used to sign in, and the other way round.

### Adding a wallet

A wallet can be added by signing a message with it (proving it is the person's own) or by its address alone, which only reads public data. An account can watch up to three wallets.

### Syncing

Syncing reads what is new on the chain, rebuilds what the wallet holds from its whole trade record (first in, first out; free tokens held at zero cost), prices it, runs the rules and stores any new alerts. The first sync of a wallet is silent, so adding a wallet does not flood the person with alerts about old holdings.

- **Who syncs:** a scheduler (every minute, for wallets not synced in the last 50 seconds), a Helius webhook when a watched wallet has a new transaction, the **Sync** button, and the Wallets page once when it opens. Pages otherwise only read what the server has stored.
- **One set of numbers:** everything read about a wallet (history, balances, prices) is shared for 20 seconds across every account, and the clock moves in 20-second steps. Syncing a wallet also syncs every account's copy of it. Two accounts watching the same wallet therefore show the same figures, and a second sync inside the window costs no calls.
- **Prices:** current prices come from DexScreener, 30 tokens to a request. A token with no pool that has real liquidity has no price. Candle sources (Birdeye, GeckoTerminal, Pyth) are used only if DexScreener cannot be reached, and a sync spends at most 30 seconds on them.
- **P&L:** realized profit from sells in the window, plus the gain so far on positions opened in the window. A sell counts only for the tokens whose purchase is in the history, so tokens bought before it starts or received free do not show their whole sale as profit. The windows end at the wallet's last sync.

### Alerts that reach you

In the app, as pop-ups with a sound (both can be turned off), and as web push notifications with the app closed. On iPhone, push works once the app is added to the Home Screen. A batch of alerts is folded into at most three notifications.

### The chat

The Agents screen creates CoTraders (several per account, kept in the `agents` table) and sets each one's name, picture, tone, a note on how you like to be spoken to, and its scope (what it is allowed to do). A chat panel (a button in the corner once the CoTrader is created, draggable on a wide screen) asks it questions. The model gets read-only tools (wallets, positions, trades, alerts) over what the app has already stored for the signed-in account, and write tools that do not change anything on their own: they build an action (change rules, add or remove a wallet, transfer funds, trade) and hand it to the page, which shows it in a confirmation box with Confirm and Reject. A transfer can split one token across up to five recipients with a separate amount for each. Watch-only wallets are read-only and cannot be used as transfer or trade sources; importing one requires a signed ownership message. That message does not authorize transactions: the connected wallet still signs each action after the person confirms. A CoTrader can be told what it may propose: rules and alerts, adding and removing wallets, transfers and trades are on by default; trading on its own (with no prompt) is off. If a transfer or trade is asked for while that scope is off, the source is watch-only, or no matching wallet can sign, the CoTrader says so rather than pretending. It is also told to ask before acting in the risky areas (transfers and trades) and to ask for anything missing. Each account gets 40 messages a day.

The model sits behind any chat-completions service that supports tools. The default is a free model on OpenRouter (NVIDIA Nemotron; the free Hermes there was withdrawn), so it costs nothing per message; it needs `AGENT_API_KEY` (or `OPENROUTER_API_KEY`), and without one the chat says it is not available. `AGENT_BASE_URL` and `AGENT_MODEL` switch it to another provider, for example the Nous Portal. A free model is shared with many people and is sometimes busy or slow.

A person can connect their own model account under Agents: "Connect OpenRouter" (OAuth with PKCE, so they sign in or sign up on OpenRouter and approve) or any provider with a key, address and model. Their key is sealed with `AGENT_KEY_SECRET`, never sent back to the page, and used only for their own chats, which then have no daily limit and are billed by their provider. The address must be a public https one (checked when saved and again on each chat), because the server calls it.

### Acting for you

A CoTrader's scope is kept with it in the `agents` table (`scope`), set on the Agents screen when it is created or edited:

| Scope | On by default | What it allows |
| --- | --- | --- |
| Manage rules & alerts | Yes | Change a wallet's rules. |
| Add & remove wallets | Yes | Start or stop watching a wallet. |
| Transfer funds | Yes | Move SOL or SPL tokens to up to five wallets in one confirmed transaction. |
| Trade when asked | Yes | Buy or sell when you tell it to. |
| Trade on its own | **No** | Act with no prompt. Turned on only if you mean it. |

Every action still goes through the same box: the CoTrader proposes it, the page shows what it would do, and you press Confirm or Reject. Confirming an account change (rules, wallets) calls the app's own API; confirming a transfer or a trade builds a Solana transaction and hands it to the wallet you connected for signing, which asks you to sign and sends it. The signing wallet is kept connected (its `solana:signAndSendTransaction` feature), unlike the wallet used to sign in, which connects and disconnects each time. Transfers support SOL, classic SPL and Token-2022 tokens, with recipient token accounts created if needed; trades are priced and routed by [Jupiter](https://jup.ag). Privacy transfers are not available yet. All of it is Solana for now.

The Wallets screen tags address-only watches as Watching and offers Import wallet in their menu. Signing an import message verifies control and unlocks wallet actions; it never grants transaction authority. Imported Solana wallets offer Transfer funds: choose any token balance, switch among imported sources, use Max, add saved or pasted recipients with separate amounts, review the total, then sign once. The privacy-transfer option is marked Coming soon.

### Data

Postgres. Production needs a [Neon](https://neon.tech) `DATABASE_URL`. In development without one, a local Postgres ([PGlite](https://pglite.dev)) keeps its data in `.data/postgres`, so it survives restarts, and a folder that will not open is set aside and replaced. Tests use memory.

### Data sources

| Source | Used for |
| --- | --- |
| [Helius](https://helius.dev) | Wallet history, balances (SOL and USDC), token metadata, webhooks |
| [DexScreener](https://dexscreener.com) | Token names, tickers, logos, current prices, market caps, liquidity, charts |
| Birdeye, GeckoTerminal, Pyth | Price history, and a fallback for current prices |
| [open.er-api.com](https://open.er-api.com) | Exchange rates for the display currencies |
| [Privy](https://privy.io) | Email and Google sign-in |
| [Jupiter](https://jup.ag) | Pricing and routing a CoTrader's (or your) swap; the transaction is signed by your own wallet |
| [OpenRouter](https://openrouter.ai) (or any chat-completions service) | The CoTrader's chat, on a free Nemotron model by default |

## Run it

Requires Node 22 and [pnpm](https://pnpm.io).

```bash
pnpm install
cp .env.example .env.local   # then fill in what you need
pnpm dev                     # http://localhost:3200
```

Without any keys the app starts, and each feature says plainly when it is not set up. Wallet syncing needs `HELIUS_API_KEY`.

### Environment

| Name | Needed for |
| --- | --- |
| `AUTH_SECRET` | Signs sessions and sign-in messages. 32 or more characters. Required in production; locally, a temporary one is made for each run, which signs everyone out on restart, so set one. |
| `HELIUS_API_KEY` | Reading wallets. Required for syncing. |
| `DATABASE_URL` | A Neon Postgres connection string. Required in production. |
| `NEXT_PUBLIC_SITE_URL` | The public https address of the app. |
| `NEXT_PUBLIC_PRIVY_APP_ID`, `PRIVY_APP_SECRET` | Email and Google sign-in. Both are needed. `PRIVY_VERIFICATION_KEY` is optional and lets tokens be verified offline. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Push notifications. `pnpm vapid` makes a pair. |
| `CRON_SECRET` | The scheduler endpoint, `GET /api/cron/check`, called about every minute with `Authorization: Bearer <CRON_SECRET>`. Vercel Cron sends it itself; a server that stays running does this with its own timer. |
| `HELIUS_WEBHOOK_SECRET`, `WEBHOOK_PUBLIC_URL` | Real-time detection: Helius calls `/api/webhooks/helius`. Needs a public https address. |
| `AGENT_API_KEY`, `AGENT_BASE_URL`, `AGENT_MODEL` | The CoTrader's chat. The key is free from OpenRouter; the other two switch provider or model. Without a key the chat is off. |
| `AGENT_KEY_SECRET` | Turns on "connect your own account" for the chat: people's own provider keys are stored encrypted with it (24+ characters, keep it the same). Without it the option is hidden. |
| `NEXT_PUBLIC_SOLANA_RPC_URL` | Optional: a custom Solana RPC used directly by the browser. Otherwise, RPC calls use the authenticated app proxy with `HELIUS_API_KEY` when set, or the public mainnet cluster. |
| `BIRDEYE_API_KEY`, `PYTH_API_KEY` | Optional price fallbacks. |

Privy's dashboard needs Email and Google login on, embedded Solana wallets on, and this app's address (and `http://localhost:3200` for development) as an allowed origin.

### Scripts

| Command | |
| --- | --- |
| `pnpm dev` | Development server on port 3200 |
| `pnpm build`, `pnpm start` | Production build and server |
| `pnpm lint`, `pnpm typecheck`, `pnpm test` | The individual checks (tests use Node's test runner and need no network) |
| `pnpm check` | Lint, typecheck, tests and build: everything a pull request has to pass |
| `pnpm vapid` | Generates a VAPID key pair |

## Code

```
src/app/            Screens (app) and API routes (api)
src/components/     Screens' parts; ui/ is the shared kit, kit/ the app's own pieces
src/lib/watch/      Positions, P&L, the sync, rules, wallets and their store
src/lib/cotrader/   The rule engine: positions and rules in, once-only alerts out
src/lib/agent/      The CoTrader: profile and scope, tools, the chat loop
src/lib/wallet/     Connecting a wallet for signing, and building transfers and swaps
src/lib/auth/       Challenges, sessions, Privy login
src/lib/tokens/     Token details, quotes, search, charts
src/lib/server/     What runs on the server: scheduler, notifications, stores
tests/              One file per area
```

How screens look and read is written down in [UI-RULES.md](UI-RULES.md): it comes from Replay and from corrections made while building, and applies to anything that touches a screen.

## Contributing

Nothing goes straight to `main`.

1. Branch, make the change, and run `pnpm check`.
2. Push the branch. A pre-push hook ([Husky](https://typicode.github.io/husky)) refuses pushes to `main` and runs `pnpm check` first, so a failure shows up before the pull request does.
3. Open a pull request. The template asks for three things, and a pull request that does not meet all of them will not be merged:
   - You ran your preferred review or bug-finding tool on the change and fixed what it found.
   - `pnpm check` passes, and the PR check on GitHub is green.
   - The pull request is clean: only files that belong to the change, no secrets or `.env` files, no leftover debug code.

The PR check runs the same four steps as `pnpm check` on Node 22.

## Not built yet

Chat commands and a Telegram bot, holder watch, billing and credits on sale, and autonomous trading that acts within limits you sign without a prompt each time (the scope flag exists and is off by default, but nothing acts on it yet). The Connections screen lists what is planned. The accounts and credits ledger (an append-only record with holds, settling and idempotency keys) exists and is tested, but nothing is sold yet, so no credits are shown.

## Open decisions

- Payments: cards, crypto, or both. The ledger can be credited either way.
- Plans, and what each credit costs.
- Where always-on syncing runs: a small worker is likely a better fit than serverless functions alone.
- Adopting the `solana:signIn` Wallet Standard feature, which checks the site against the wallet's own record, so a look-alike site cannot ask for the same signature.
