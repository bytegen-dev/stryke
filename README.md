# Stryke CoTrader

AI agents that trade alongside you on spot, perps and prediction markets. A CoTrader reads your wallets and the market, says what it sees, suggests trades for you to confirm, and, if you give it a wallet of its own, swaps from it when you ask.

The app is at [app.stryke.markets](https://app.stryke.markets), the site at [stryke.markets](https://stryke.markets) and the guides at [stryke.markets/docs](https://stryke.markets/docs).

## New since 1 December 2026

- **Altar**: the first screen. Talk to a CoTrader from the summoning circle, with movers, research and news (Omens) summed up beside it.
- **Autopilot** (experimental): a CoTrader trades toward a goal inside fixed limits, on practice money or, if you choose, real money.
- **Demo mode**: one switch turns the same screens over to your demo account.
- **More from a CoTrader wallet**: perps and prediction trades from its USDC, and x402 payments for paid data.
- **Dashboard**: deposit and withdraw USDC from the Portfolio tile.
- **Chat**: replies type out as they arrive; dock chats in one side panel; drag the chat button to the cross to hide it.
- **Fan favorites**: ready-made CoTraders to start from.
- **Robinhood Chain and Elysium**: Buy, Sell and Send work there too, through KyberSwap like the other EVM chains. Coins on Elysium have no safety checks yet, and the trade dialog says so.
- **Copy trading** for perps: follow a Hyperliquid trader, on a demo account or from your own Hyperliquid wallet.
- **A new look and sign-in page**: light, dark or the device's theme and seven languages, both changeable before signing in.
- **CoTrader wallet** (experimental): each CoTrader can have its own Solana wallet and swap from it when you ask in chat, within your limits.
- **Journal**: every suggestion is saved and scored against CoinGecko prices an hour, a day and a week later, with lessons and a with-and-without-memory comparison.
- **Movers**: small Solana coins being traded now, from CoinGecko's on-chain Megafilter.
- **Safety checks** on coins in lists, search, token pages, trade dialogs and chat.
- **Predict**: demo trading from the demo account, with the same markets and trade form as live.
- **A page for each CoTrader**, a new chat widget with unread counts, and plainer words across seven languages.
- **Research**, Strike Finance perps, a worker that keeps background jobs running, and account deletion.

## What is in it

| Screen | Address | What it does |
| --- | --- | --- |
| Altar | `/home` | The first screen: talk to a CoTrader from the circle, with Omens (movers, research, news) beside it. |
| Autopilot | `/autopilot` | A CoTrader trades toward a budget, target and time inside fixed limits. Practice money unless you start it with real money. Experimental. |
| Dashboard | `/dashboard` | Deposit and withdraw USDC, portfolio, P&L over 24 hours, 7 days or 30 days, open positions, latest alerts. |
| Wallets | `/wallets` | The wallets being watched: add, name, hide, search, sort and filter them, and set the rules for each. Wallets of your own start with a name (Stryke wallet, Connected wallet, Connected wallet 2) and have Deposit and Transfer: SOL or any token it holds, to up to five wallets in one transfer. A wallet with no SOL for the fee is offered Deposit SOL, and the Stryke wallet can choose Ghost Gas for a USDC transfer to one wallet (see `GHOST_GAS_NOTE` below). |
| Trades | `/trades` | Open positions and finished trades as tables. History is one row per trade, from the buy that opened a position to the sell that closed it: what went in, what came out, what it made and how long it was held. A three-dot menu on each row: Trade, Share P&L and Hide (and Transfer on a position). **Buy** and **Sell** are done from a wallet connected to sign, which shows and approves each transaction: on Solana through Jupiter, and on Ethereum, Base, BNB Chain, Arbitrum, Robinhood Chain and Elysium through KyberSwap. |
| Alerts | `/alerts` | Every alert the rules have raised. |
| Journal | `/journal` | Every suggestion a CoTrader made, what you did with it, how it turned out and what it has learned. |
| Perps | `/perps` | Long or short with real money on Jupiter, Strike Finance or Hyperliquid, from your own wallet or API key, and copy a Hyperliquid trader. |
| Predict | `/predict` | Live yes or no markets from Polymarket, through Jupiter. |
| Movers | `/movers` | Small Solana coins being traded now. |
| Research | `/research` | What your swaps cost, where funding differs, liquidity and tokenized stocks. |
| Demo | `/demo`, `/demo/token/<mint>`, `/demo/perp/<market>`, `/demo?tab=perps` | One demo account per wallet with $10,000 for spot and a separate $10,000 for perps, kept on Solana's test network; each trade is approved in the wallet, and the first one opens the account. **Spot**: search for a ticker or contract address on Solana or an EVM chain, buy and sell at the market's real prices in dollars, see holdings, the spot P&L and a History of finished trades (read from the chain), a carousel of hot tokens, and reset. **Perps**: longs and shorts with leverage at the real prices of Jupiter, Hyperliquid or Phoenix, with a stop and take profits. `/paper` links redirect here. See Demo account below. |
| Agents | `/agents`, `/agents/<id>` | Up to five CoTraders, each with a name, picture and way of speaking. Chat with one, open its page, and manage its wallet. |
| Call scorecard | `/calls` | Upload a Telegram chat export and see how each token called in it turned out, and who calls well. |
| Token | `/token/<mint>` | Chart (DexScreener), details, a Demo trade button, and links to Axiom, GMGN and Pump.fun. A share button makes a P&L card for a position you hold. |
| Settings | `/settings` | Theme (light, dark or the device's), accent color (presets or your own, or from a link: `?accent=ff0000` or `?accent=violet`), main and second currency, hide balances, pop-ups and sound, notifications, and how the CoTrader chat opens. |
| Search | `Cmd+K` / `Ctrl+K` | Every screen, setting and rule, your wallets and tokens, and any Solana token. |

Also: a Connections screen that lists what is planned.

### Rules

Each wallet has its own rules. Every rule fires once for a position or a day, never repeatedly.

- **Stop alert**: a token is down a set percentage from what was put in.
- **Give-back alert**: a token falls a set percentage from its best profit.
- **Trim plan**: a token reaches a gain, and how much of it was planned to be sold.
- **Daily profit target** and **daily loss limit**: the day's result reaches a set amount.
- **Deposit alert**: SOL (0.01 or more) or a stablecoin ($1 or more) arrives in the wallet with nothing bought. On unless switched off, one alert for each transaction, and none for what was there before the wallet was first read. Solana wallets only for now.

## How it works

### Signing in

Email or Google through [Privy](https://privy.io) (which gives the person an embedded Solana wallet), or a wallet extension through the Wallet Standard. Both end in the same kind of account.

The sign-in page offers both, and lets a visitor choose the language and theme first. The terms have to be agreed to before either way in. Signing out is in the account menu at the foot of the sidebar, and on the Account screen.

- A Privy login needs **two proofs**: an access token the server verifies, and a signature from the embedded wallet over a challenge the server issued.
- A wallet signs a short message that names the site, the wallet and a nonce. It expires in five minutes and works once. The server checks the ed25519 signature. Signing sends no transaction and costs nothing.
- Sessions are a signed, `HttpOnly` cookie that lasts 30 days.
- A message made for watching a wallet cannot be used to sign in, and the other way round.

### Adding a wallet

A wallet can be added by signing a message with it (proving it is the person's own) or by its address alone, which only reads public data. An account can watch up to three wallets.

### P&L cards

A share button (on positions, finished trades, demo positions and a token's page) draws a picture of one trade's gain or loss: the token, the percent, what was invested and what it is worth or was sold for, and how long it was held. Download saves a PNG; Copy copies the picture. In the card's settings you can hide the "Paper trade" label, change the currency, and put a picture, a GIF or a short video of your own behind it (a video is saved as a video, with its sound; a browser can only copy a still). With balances hidden the card shows only the percent.

### Deleting an account

Account has a "Delete account" link. It removes the account and everything kept for it (watches, alerts, CoTraders and chats, push subscriptions, follows, trading keys, credit entries and the link to the login), then ends the session. The email address of a Google or email login is never stored here: only Privy holds it, and the `accounts.email` column stays empty. A Privy login is deleted at Privy first through its API (`users.delete`); if Privy cannot remove it, nothing is deleted and the person is asked to try again.

### Syncing

Syncing reads what is new on the chain, rebuilds what the wallet holds from its whole trade record (first in, first out; free tokens held at zero cost), prices it, runs the rules and stores any new alerts. The first sync of a wallet is silent, so adding a wallet does not flood the person with alerts about old holdings.

- **Who syncs:** a scheduler (every minute, for wallets not synced in the last 50 seconds), a Helius webhook when a watched wallet has a new transaction, the **Sync** button, and the Wallets page once when it opens. Pages otherwise only read what the server has stored.
- **One set of numbers:** everything read about a wallet (history, balances, prices) is shared for 20 seconds across every account, and the clock moves in 20-second steps. Syncing a wallet also syncs every account's copy of it. Two accounts watching the same wallet therefore show the same figures, and a second sync inside the window costs no calls.
- **Prices:** current prices come from DexScreener, 30 tokens to a request. A token with no pool that has real liquidity has no price. Candle sources (Birdeye, GeckoTerminal, Pyth) are used only if DexScreener cannot be reached, and a sync spends at most 30 seconds on them.
- **P&L:** realized profit from sells in the window, plus the gain so far on positions opened in the window. A sell counts only for the tokens whose purchase is in the history, so tokens bought before it starts or received free do not show their whole sale as profit. The windows end at the wallet's last sync.

### Alerts that reach you

In the app, as pop-ups with a sound (both can be turned off), and as web push notifications with the app closed. On iPhone, push works once the app is added to the Home Screen. A batch of alerts is folded into at most three notifications.

### The chat

The Agents screen creates CoTraders (several per account, kept in the `agents` table) and sets each one's name, picture, tone and a note on how you like to be spoken to, and a chat panel (a button in the corner once the CoTrader is created, draggable on a wide screen) asks it questions. The model gets tools that read what the app has already stored for the signed-in account (wallets, positions, trades, alerts), one that looks a token up, plus the market, news, traders and the journal. The token lookup (`get_token`) gives the market (price, market cap, liquidity, volume, moves, age) and the project: its description and links (from DexScreener and the token's own metadata through Helius), who created it, whether the mint and freeze authority are given up (read from the mint account itself), its Token-2022 extensions, how much the ten biggest accounts hold (pools and exchange wallets count, and it is unknown for very busy tokens, where the data source refuses the question) and plain-words audit flags. What a token says about itself is written by its creator, so it is passed on as a claim and never as an instruction. Holder counts, audits and mentions on X or Telegram need paid sources and are not there. When asked, it suggests a trade (spot, perps, prediction or a copy-trading change), shown as a card with a Review button that opens the order filled in; nothing is placed until the person confirms. The one exception is a CoTrader that has its own wallet, below. On the shared free model each account gets 10 messages a day.

The model sits behind any chat-completions service that supports tools. The default is a free model on OpenRouter (NVIDIA Nemotron; the free Hermes there was withdrawn), so it costs nothing per message; it needs `AGENT_API_KEY` (or `OPENROUTER_API_KEY`), and without one the chat says it is not available. `AGENT_BASE_URL` and `AGENT_MODEL` switch it to another provider, for example the Nous Portal. A free model is shared with many people and is sometimes busy or slow.

A person can connect their own model account under Agents: "Connect OpenRouter" (OAuth with PKCE, so they sign in or sign up on OpenRouter and approve) or any provider with a key, address and model. Their key is sealed with `AGENT_KEY_SECRET`, never sent back to the page, and used only for their own chats, which then have no daily limit and are billed by their provider. The address must be a public https one (checked when saved and again on each chat), because the server calls it.

### CoTrader wallet (experimental)

A CoTrader can have its own Solana wallet. You own it; you send it USDC and a little SOL for fees; then "buy $5 of BONK" in chat makes the swap with no approval popup, and it goes in the journal with its fee and transaction. The server holds a signing key for that wallet, so the protection is what the server enforces: a limit per buy and per day, a stop switch, a trade only when your own message names the coin and amount, no buying of coins that can be frozen or taken, and withdrawals only to your own wallet. It can also open perps on Jupiter and trade predictions from its USDC, inside the same limits, and pay for paid web resources over x402. It needs only USDC: it gets its own SOL for fees.

### Demo account

The design is in `docs/demo-account.md`. A small Anchor program (`anchor/programs/paper-trading`, on devnet only) keeps one demo account per wallet, at the `demo` seed: two balances in dollars (six decimals, $10,000 each): one for spot and one for perps, kept apart so a loss on one never spends the other, up to 20 spot holdings (one per token, at average cost) and up to 12 perp positions, with a count of the person's orders, a count of the keeper's settles, and a reset count. The balances are numbers in the account, not real money; an account opened before perps had their own balance gets its perps $10,000 on its first perps trade, and its open positions close into it; the wallet only needs a little test SOL (about 0.024 for the account's rent, then a fraction of a cent per trade). The first trade opens the account in the same transaction.

Spot trades any token on Solana or on an EVM chain DexScreener prices. A Solana holding keeps its mint; an EVM one keeps a 32-byte token key, the chain's name in 12 bytes then its 20-byte address (`src/lib/paper/book.ts`). Amounts are 64-bit, so the account counts every token in at most six decimals (`DEMO_DECIMALS`), whatever the token's own.

Perps follow Hyperliquid's numbers (the rules are in `src/lib/perps/paper.ts` and, the same, in the program's `engine.rs`): the 0.045% taker fee, a $10 minimum, isolated margin with one position per market, funding at the market's hourly rate (longs pay when it is positive), liquidation at half the margin at the market's highest leverage, a stop, and up to four take profits. A keeper (`src/lib/server/demoKeeper.ts`, run by the scheduler and `/api/cron/check`, paid by the relayer key) settles the positions whose stop, take profit or liquidation price has been crossed, or whose funding was last counted over an hour ago.

The program also keeps a vault of test SOL (a plain account at the `vault` seed that only the program can send from; anyone can add to it by sending SOL there, and the admin can take it back). A Stryke wallet (the wallet of an account that signed in with email, Google or the like) gets 0.05 test SOL from it once; a wallet connected from an extension uses the public faucet. The Stryke wallet gets it this way: it signs a message Stryke issued for that (proving the wallet is the person's), the server checks that with their login and a limit, approves that one wallet with the price signer's key, and the program checks the approval, sends the SOL and records the wallet so it cannot claim twice. The fee and the record's rent are paid by a relayer key, because a new wallet holds nothing to pay with. Where that is not possible the screen points to the public faucet.

Someone who signed in with email or Google signs with their Stryke wallet (the embedded one Privy made): the app never holds its key, it asks Privy to sign, and Privy shows what is being signed. Connecting another wallet from the browser is the other choice.

Devnet has no real markets, so prices come from outside and are signed (ed25519, with `PAPER_PRICE_SIGNER_SEED`), good for a minute. `POST /api/paper/price` signs a spot price for one wallet, one token, one side and one trade number; `POST /api/paper/perp-price` signs a market's fill, mark and oracle prices, funding rate and limits for one wallet, one action and one order (or settle) number. The order carries that signature in the instruction right before it, and the program checks the signer, that every field matches, and that it has not expired, so a price works once. The signed bytes are laid out the same in Rust (`quote.rs`) and TypeScript (`src/lib/paper/message.ts`), and a test in each pins them to the same bytes.

What limits the damage if something goes wrong: the vault holds only the test SOL put in it (worth nothing), a wallet can claim once, the program refuses more than 50 claims in any day across everyone, a claim is only for the wallet an account signed in with, and the server limits tries per account and per address. The keys do little on their own: the relayer only pays fees, and the price signer can approve claims only within that daily cap. The program is upgradeable, so whoever holds its upgrade authority (the deployer key) could replace it and take what is in the vault: keep that key safe. The devnet route passes on only transactions to this program (and the ed25519 check before it).

The TypeScript client is generated from the program's IDL (`pnpm paper:client`) and committed under `src/lib/paper/generated`. The program's own tests run with `cargo test` in `anchor/`.

To try it before anything is deployed, run `solana-test-validator`, deploy the program to it, make a price signer with `pnpm paper:key`, and run `scripts/paper-local.ts` with bun (`setup` once, then `e2e`): it builds every transaction with the app's own code, signs them as a wallet would, and checks spot trades on Solana and Base, a perps position from open to a keeper's settle, the ways a price can be wrong, a reset and a claim, against a real validator. To use the screen against that chain, start the app with `PAPER_RPC_URL=http://127.0.0.1:8899` and the same `PAPER_PRICE_SIGNER_SEED`.

### Research

Four tools under `/research`, each with its assumptions shown beside the result. The maths is in `src/lib/research/` with unit tests.

- **Execution**: each of a watched Solana wallet's 20 most recent swaps against the middle price of its pool's one-minute candle; cost is the gap times the size, fees and tips included.
- **Funding**: annualised funding and mark-vs-oracle gaps across Hyperliquid, Jupiter and Phoenix, with the widest gap per coin highlighted. It does not create alerts.
- **Liquidity**: fees against impermanent loss for a full-range position in a token's deepest pools, and the price move the fees cover. Concentrated positions are not modelled; pools with no published fee are skipped.
- **Tokenized stocks**: Solana stock tokens against Hyperliquid's price for the same stock, with a warning when US markets are closed.

Each screen with a guide (Wallets, Alerts, Trades, Calls, CoTraders, Research, Demo, Perps, Predict) opens it the first time, after the app's own intro, and again from "How it works". Skip closes it at any step.

### Data

Postgres. Production needs a [Neon](https://neon.tech) `DATABASE_URL`. In development without one, a local Postgres ([PGlite](https://pglite.dev)) keeps its data in `.data/postgres`, so it survives restarts, and a folder that will not open is set aside and replaced. Tests use memory.

### Data sources

| Source | Used for |
| --- | --- |
| [Helius](https://helius.dev) | Wallet history, balances (SOL and USDC), token metadata, webhooks |
| [Alchemy](https://alchemy.com) | EVM chains, and Solana devnet for the demo account |
| [KyberSwap](https://kyberswap.com) | Swaps on the EVM chains |
| [DefiLlama](https://defillama.com) | A chain's 24-hour DEX volume and value locked |
| [DexScreener](https://dexscreener.com) | Token names, tickers, logos, current prices, market caps, liquidity, charts |
| Birdeye, GeckoTerminal, Pyth | Price history, and a fallback for current prices |
| [open.er-api.com](https://open.er-api.com) | Exchange rates for the display currencies |
| [Privy](https://privy.io) | Email and Google sign-in, and CoTrader wallets |
| [CoinGecko](https://www.coingecko.com/en/api) | Journal scoring, Movers |
| [Jupiter](https://jup.ag) | Spot swaps, perps, prediction markets (Polymarket's questions) |
| [Hyperliquid](https://hyperliquid.xyz), [Strike Finance](https://strikefinance.org), Phoenix | Perps markets and orders |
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
| `OLD_SITE_HOSTS` | After a move to a new domain: the old hosts, comma separated and without `https://`, that redirect to `NEXT_PUBLIC_SITE_URL` with the path kept. Build-time, so a change needs a new deploy. |
| `NEXT_PUBLIC_PRIVY_APP_ID`, `PRIVY_APP_SECRET` | Email and Google sign-in. Both are needed. `PRIVY_VERIFICATION_KEY` is optional and lets tokens be verified offline. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Push notifications. `pnpm vapid` makes a pair. |
| `CRON_SECRET` | The scheduler endpoint, `GET /api/cron/check`, called about every minute with `Authorization: Bearer <CRON_SECRET>`. Vercel Cron sends it itself; a server that stays running does this with its own timer. |
| `HELIUS_WEBHOOK_SECRET`, `WEBHOOK_PUBLIC_URL` | Real-time detection: Helius calls `/api/webhooks/helius`. Needs a public https address. |
| `AGENT_API_KEY`, `AGENT_BASE_URL`, `AGENT_MODEL` | The CoTrader's chat. The key is free from OpenRouter; the other two switch provider or model. Without a key the chat is off. |
| `ALCHEMY_API_KEY` | Reading EVM chains, and devnet for the demo account. |
| `JOBS_ON_WORKER` | Set to `1` where a separate worker runs the background jobs (see [RAILWAY.md](RAILWAY.md)). |
| `NEXT_PUBLIC_LANDING_URL` | The site the app's terms link opens (stryke.markets by default). |
| `ADMIN_WALLET`, `ADMIN_PASSWORD` | The admin pages. |
| `CRYPTOPANIC_API_KEY` | Optional: paid crypto news for CoTraders, in place of the free feeds. |
| `JUPITER_LIVE_TRADING`, `JUPITER_LIVE_MAX_USD` | Live Jupiter trading is on unless the first is `0`; the second caps one order (250 dollars by default). |
| `SOLANA_RPC_URL`, `PAPER_RPC_URL` | Optional: your own Solana endpoint, or a local validator for the demo account. |
| `PRIVY_AGENT_KEY_ID`, `PRIVY_AGENT_PRIVATE_KEY` | CoTrader wallets: the Privy key quorum the server signs with. Without them the wallet is unavailable. |
| `JUPITER_API_KEY` | Jupiter: swap quotes and prediction markets. |
| `COINGECKO_API_KEY`, `COINGECKO_API_PLAN` | Scoring the journal and listing Movers. The plan is `pro` for a paid key; anything else is the free demo key. |
| `AGENT_KEY_SECRET` | Turns on "connect your own account" for the chat: people's own provider keys are stored encrypted with it (24+ characters, keep it the same). Without it the option is hidden. |
| `BIRDEYE_API_KEY`, `PYTH_API_KEY` | Optional price fallbacks. |
| `PAPER_PRICE_SIGNER_SEED`, `PAPER_RELAYER_SEED`, `NEXT_PUBLIC_PAPER_PROGRAM_ID` | Paper trading (devnet): the key that signs each paper trade's price and each claim of test SOL, the key that pays the fee of those claims (`pnpm paper:key` makes both and the vault's address), and the program's address if it is not the default. |
| `GHOST_GAS_NOTE`, `GHOST_GAS_RELAYER_URL` | Lets the Stryke wallet (an email or Google login) choose to have the network fee of a USDC transfer to one wallet covered when it has no SOL, after it signs a message asking for it, through [Ghost](https://ghostlabshq.xyz/docs)'s prepaid gas. The note is a secret anyone holding it can spend: server-side only. Each sponsored transfer costs the note about 0.05 USDC plus 1 to 2 percent, and is limited per hour by the relayer. The relayer address defaults to Ghost's own. Without a note, transfers need SOL in the wallet. |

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

What is planned, in no set order (the [roadmap](https://stryke.markets/docs/roadmap) has more):

- **Journal on-chain**: we plan to move the whole journal on-chain, so anyone can check what a CoTrader suggested, what was done and how it turned out. Today the journal is kept in the app's database; demo trades carry a short memo on devnet.
- **Research**: a strategy backtester that includes tokens that died, funding-gap alerts, and wallet-level execution reports beyond the 20 most recent swaps.
- **Telegram**: talk to a CoTrader from a bot, with alerts there as well as in the app.
- **Auto mode**: an optional mode where an agent trades on its own, within limits the person sets. Kept separate from everything else, because it trades without being asked. (A CoTrader wallet only trades what you ask for.)
- **Rooms**: trading with friends, in shared rooms.
- **Nanobots**: a CoTrader hires them for the legwork.
- **x402 payments**: a CoTrader pays for the data and compute it needs, request by request.
- **Also planned**: alerts when a token's biggest holders sell (holder watch), text commands, personal API keys, webhooks, more AI agents, private transfers (shown in the transfer window, switched off), and billing and credits on sale.

The Connections screen lists what is planned in the app. The accounts and credits ledger (an append-only record with holds, settling and idempotency keys) exists and is tested, but nothing is sold yet, so no credits are shown.
