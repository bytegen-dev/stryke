# Stryke CoTrader

Stryke CoTrader watches a Solana wallet against its owner's own rules and tells them when one is met. It reads the wallet, works out what it holds and what each position cost, and sends an alert when a position or the day crosses a line the owner set. The CoTrader itself only tells: it has no tool that trades or moves anything. Buying, selling and transferring are done by the person, from their own wallet, with each one approved there. The one thing it can do is suggest a paper (practice) trade when asked: it is shown in the chat as a card to review, and nothing is placed until the person approves it in their own wallet.

It is the app side of [Replay](https://replay.money), which looks back at past trades, and it runs at [app.replay.money](https://app.replay.money). The two projects share their documentation: [replay.money/docs/cotrader](https://replay.money/docs/cotrader).

> You can't change the past. You can learn from it.

## What is in it

| Screen | Address | What it does |
| --- | --- | --- |
| Overview | `/dashboard` | Portfolio, P&L over 24 hours, 7 days or 30 days, open positions, latest alerts. |
| Wallets | `/wallets` | The wallets being watched: add, name, hide, search, sort and filter them, and set the rules for each. Wallets of your own start with a name (Stryke wallet, Connected wallet, Connected wallet 2) and have Deposit and Transfer: SOL or any token it holds, to up to five wallets in one transfer. A wallet with no SOL for the fee is offered Deposit SOL, and the Stryke wallet can choose Ghost Gas for a USDC transfer to one wallet (see `GHOST_GAS_NOTE` below). |
| Trades | `/trades` | Open positions and finished trades as tables. History is one row per trade, from the buy that opened a position to the sell that closed it: what went in, what came out, what it made and how long it was held. A three-dot menu on each row: Trade, Share P&L and Hide (and Transfer on a position). **Buy** and **Sell** (priced by Jupiter) are done from a wallet connected to sign, which shows and approves each transaction. |
| Alerts | `/alerts` | Every alert the rules have raised. |
| Paper trading | `/paper`, `/paper/token/<mint>`, `/paper?tab=perps` | Two tabs. **Spot**: practice with paper SOL: open a paper account from a connected wallet or your Stryke wallet (100 paper SOL), search for a ticker or contract address, buy and sell at the market's real prices on a token's own paper page, see positions, the P&L and a History of finished trades, open to close (read from the chain), a carousel of hot tokens, and reset. It runs on Solana's test network, so nothing is real money; each trade is approved in the wallet. **Perps**: longs and shorts with leverage and 10,000 paper USDC on Hyperliquid's real markets (crypto, and the stock and pre-IPO markets on its `xyz` exchange), with a stop and a take-profit set as a percent of the money put in. See Paper perps below. |
| Agents | `/agents` | Create up to five CoTraders: give each a name and a picture (a generated avatar, or your own), choose how it speaks, change or delete it, and chat with it. It can look at your wallets, positions, trades and alerts. |
| Call scorecard | `/calls` | Upload a Telegram chat export and see how each token called in it turned out, and who calls well. |
| Token | `/token/<mint>` | Chart (DexScreener), details, a Paper trade button (paper SOL on Solana, pUSD on the EVM chains), and links to Axiom, GMGN and Pump.fun. A share button makes a P&L card for a position you hold. |
| Settings | `/settings` | Theme (light, dark, black or the device's), accent color (presets or your own), main and second currency, hide balances, pop-ups and sound, notifications, and how the CoTrader chat opens. |
| Search | `Cmd+K` / `Ctrl+K` | Every screen, setting and rule, your wallets and tokens, and any Solana token. |

Also: a Recap link on each wallet that opens [Replay's recap](https://replay.money/recap) for it, and a Connections screen that lists what is planned.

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

- A Privy login needs **two proofs**: an access token the server verifies, and a signature from the embedded wallet over a challenge the server issued.
- A wallet signs a short message that names the site, the wallet and a nonce. It expires in five minutes and works once. The server checks the ed25519 signature. Signing sends no transaction and costs nothing.
- Sessions are a signed, `HttpOnly` cookie that lasts 30 days.
- A message made for watching a wallet cannot be used to sign in, and the other way round.

### Adding a wallet

A wallet can be added by signing a message with it (proving it is the person's own) or by its address alone, which only reads public data. An account can watch up to three wallets.

### P&L cards

A share button (on positions, finished trades, paper positions and a token's page) draws a picture of one trade's gain or loss: the token, the percent, what was invested and what it is worth or was sold for, and how long it was held. Download saves a PNG; Copy copies the picture. In the card's settings you can hide the "Paper trade" label, change the currency, and put a picture, a GIF or a short video of your own behind it (a video is saved as a video, with its sound; a browser can only copy a still). With balances hidden the card shows only the percent.

### Syncing

Syncing reads what is new on the chain, rebuilds what the wallet holds from its whole trade record (first in, first out; free tokens held at zero cost), prices it, runs the rules and stores any new alerts. The first sync of a wallet is silent, so adding a wallet does not flood the person with alerts about old holdings.

- **Who syncs:** a scheduler (every minute, for wallets not synced in the last 50 seconds), a Helius webhook when a watched wallet has a new transaction, the **Sync** button, and the Wallets page once when it opens. Pages otherwise only read what the server has stored.
- **One set of numbers:** everything read about a wallet (history, balances, prices) is shared for 20 seconds across every account, and the clock moves in 20-second steps. Syncing a wallet also syncs every account's copy of it. Two accounts watching the same wallet therefore show the same figures, and a second sync inside the window costs no calls.
- **Prices:** current prices come from DexScreener, 30 tokens to a request. A token with no pool that has real liquidity has no price. Candle sources (Birdeye, GeckoTerminal, Pyth) are used only if DexScreener cannot be reached, and a sync spends at most 30 seconds on them.
- **P&L:** realized profit from sells in the window, plus the gain so far on positions opened in the window. A sell counts only for the tokens whose purchase is in the history, so tokens bought before it starts or received free do not show their whole sale as profit. The windows end at the wallet's last sync.

### Alerts that reach you

In the app, as pop-ups with a sound (both can be turned off), and as web push notifications with the app closed. On iPhone, push works once the app is added to the Home Screen. A batch of alerts is folded into at most three notifications.

### The chat

The Agents screen creates CoTraders (several per account, kept in the `agents` table) and sets each one's name, picture, tone and a note on how you like to be spoken to, and a chat panel (a button in the corner once the CoTrader is created, draggable on a wide screen) asks it questions. The model gets read-only tools over what the app has already stored for the signed-in account (wallets, positions, trades, alerts), one that looks a token up, and nothing that trades or changes anything. The token lookup (`get_token`) gives the market (price, market cap, liquidity, volume, moves, age) and the project: its description and links (from DexScreener and the token's own metadata through Helius), who created it, whether the mint and freeze authority are given up (read from the mint account itself), its Token-2022 extensions, how much the ten biggest accounts hold (pools and exchange wallets count, and it is unknown for very busy tokens, where the data source refuses the question) and plain-words audit flags. What a token says about itself is written by its creator, so it is passed on as a claim and never as an instruction. Holder counts, audits and mentions on X or Telegram need paid sources and are not there. The one action is `propose_paper_trade`: when asked, the CoTrader suggests a paper trade, which is shown in the chat as a card with a Review button; that opens the paper trade dialog filled in, and nothing is placed until the person approves it in their own wallet (the CoTrader cannot sign, send or see whether they do). Each account gets 40 messages a day.

The model sits behind any chat-completions service that supports tools. The default is a free model on OpenRouter (NVIDIA Nemotron; the free Hermes there was withdrawn), so it costs nothing per message; it needs `AGENT_API_KEY` (or `OPENROUTER_API_KEY`), and without one the chat says it is not available. `AGENT_BASE_URL` and `AGENT_MODEL` switch it to another provider, for example the Nous Portal. A free model is shared with many people and is sometimes busy or slow.

A person can connect their own model account under Agents: "Connect OpenRouter" (OAuth with PKCE, so they sign in or sign up on OpenRouter and approve) or any provider with a key, address and model. Their key is sealed with `AGENT_KEY_SECRET`, never sent back to the page, and used only for their own chats, which then have no daily limit and are billed by their provider. The address must be a public https one (checked when saved and again on each chat), because the server calls it.

### Paper trading

A small Anchor program (`anchor/programs/paper-trading`, on devnet only) keeps each wallet's paper account: a balance and up to 32 open lots, one per buy, which a sell uses oldest first. The balance is a number in the account, not real SOL; the wallet only needs a little test SOL (about 0.02 to open the account, whose rent is most of it, then a fraction of a cent per trade). The program also keeps a vault of test SOL (a plain account at the `vault` seed that only the program can send from; anyone can add to it by sending SOL there, and the admin can take it back). A Stryke wallet (the wallet of an account that signed in with email, Google or the like) gets 0.05 test SOL from it once; a wallet connected from an extension uses the public faucet. The Stryke wallet gets it this way: it signs a message Stryke issued for that (proving the wallet is the person's), the server checks that with their login and a limit, approves that one wallet with the price signer's key, and the program checks the approval, sends the SOL and records the wallet so it cannot claim twice. The fee and the record's rent are paid by a relayer key, because a new wallet holds nothing to pay with. Where that is not possible the screen points to the public faucet (which signs people in and cannot be called from here, so the button copies the address and opens it; it gives test SOL up to 2 times every 8 hours).

Someone who signed in with email or Google signs with their Stryke wallet (the embedded one Privy made): the app never holds its key, it asks Privy to sign, and Privy shows what is being signed. Connecting another wallet from the browser is the other choice.

Devnet has no real markets, so a trade's price comes from outside: `POST /api/paper/price` reads the real mainnet price, and signs it (ed25519, with `PAPER_PRICE_SIGNER_SEED`) for one wallet, one token, one side and one trade number, good for a minute. The trade carries that signature in the instruction right before it, and the program checks that the signer is the one it was given, that every field matches the trade being made, and that the price has not expired. A price therefore works once, for that trade. The signed bytes are laid out the same in Rust (`quote.rs`) and TypeScript (`src/lib/paper/message.ts`), and a test in each pins them to the same bytes.

What limits the damage if something goes wrong: the vault holds only the test SOL put in it (worth nothing), a wallet can claim once (its claim record is the limit), the program refuses more than 50 claims in any day across everyone, a claim is only for the wallet an account signed in with, and the server limits tries per account and per address. The keys do little on their own: the relayer only pays fees, and the price signer can approve claims only within that daily cap. The program is upgradeable, so whoever holds its upgrade authority (the deployer key) could replace it and take what is in the vault: keep that key safe, and on a deployment that matters, hand it to a multisig or make the program final. The devnet route passes on only transactions to this program (and the ed25519 check before it).

Tokens on the EVM chains (Ethereum, Base, BNB Chain and the others DexScreener prices) are paper traded in **pUSD**, practice dollars, from a second account the same program keeps for the same Solana wallet (the `paper-usd` seed): 10,000 pUSD with nine decimals, its own lots, trade count and reset, and the paper SOL account is never touched by it. A pUSD price is the same signed message under its own tag (`replay-paper-usd-q-v1`), so a price for one account is refused by the other. Where a Solana lot keeps a mint, a pUSD lot keeps a 32-byte token key: the chain's name in the first 12 bytes, then the token's 20-byte address (`src/lib/paper/book.ts`). `POST /api/paper/price` with `chain` prices the token in dollars and reads its decimals from the chain. A token's page on an EVM chain has Paper trade, its paper page opens the pUSD account when there is none, and the Paper screen shows the pUSD account under the paper SOL one. The program must be upgraded on devnet before any of this works there.

The TypeScript client is generated from the program's IDL (`pnpm paper:client`) and committed under `src/lib/paper/generated`. The program's own tests run with `cargo test` in `anchor/`.

To try it before anything is deployed, run `solana-test-validator`, deploy the program to it, make a price signer with `pnpm paper:key`, and run `scripts/paper-local.ts` with bun (`setup` once, then `e2e`): it builds every transaction with the app's own code, signs them as a wallet would, and checks the trade, the replay and the ways a price can be wrong against a real validator. To use the screen against that chain, start the app with `PAPER_RPC_URL=http://127.0.0.1:8899` and the same `PAPER_PRICE_SIGNER_SEED`.

### Paper perps

Practice with leverage on Hyperliquid's real markets, with paper USDC that Stryke keeps: nothing is sent to Hyperliquid and no wallet signs anything. The markets are read from Hyperliquid's public info endpoint (no key), at most once every five seconds for the whole server (`src/lib/perps/markets.ts`).

The rules (`src/lib/perps/paper.ts`, plain logic with tests) follow Hyperliquid's own numbers: a market order fills at the book's price for a normal size and pays the 0.045% taker fee; margin is isolated, one position per market; funding is the market's hourly rate (longs pay when it is positive); and a position is liquidated when what is left of its margin falls to the maintenance margin (half the margin at the market's highest leverage), losing its margin and never more. A stop closes the whole position and a take-profit sells its share of the opening size, both against the mark price. Funding is counted from the current rate over the time since the last settle, so it is close to, not exactly, what Hyperliquid charges hour by hour.

Each account's paper perps are one row in `paper_perps`, changed with a version number so two changes at once cannot overwrite each other. The scheduler (and `/api/cron/check`) settles the accounts with open positions every minute, so stops, take-profits and liquidations happen with the app closed; they do not send an alert yet.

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

What is planned, in no set order (the [docs](https://replay.money/docs/cotrader/coming-soon) say the same, without dates):

- **Perps**: live and paper trading powered by Hyperliquid, and perps on Solana.
- **Telegram**: talk to a CoTrader from a bot, with alerts there as well as in the app.
- **Auto mode**: an optional mode where an agent trades on its own, within limits the person sets. Kept separate from everything else, because every other trade is the person's to approve.
- **Rooms**: trading with friends, in shared rooms.
- **Also planned**: alerts when a token's biggest holders sell (holder watch), text commands, personal API keys, webhooks, more AI agents, private transfers (shown in the transfer window, switched off), and billing and credits on sale.

The Connections screen lists what is planned in the app. The accounts and credits ledger (an append-only record with holds, settling and idempotency keys) exists and is tested, but nothing is sold yet, so no credits are shown.

## Open decisions

- Payments: cards, crypto, or both. The ledger can be credited either way.
- Plans, and what each credit costs.
- Where always-on syncing runs: a small worker is likely a better fit than serverless functions alone.
- Adopting the `solana:signIn` Wallet Standard feature, which checks the site against the wallet's own record, so a look-alike site cannot ask for the same signature.
- Perps, when they are built (not started; what exists comes first). Leanings, not decisions:
  - **Venue**: Hyperliquid. The markets people ask about (a stock or pre-IPO perp such as SPCX) are there, and its agent wallets can place and cancel orders but cannot withdraw. Solana perps venues are narrower, and have had incidents. Whether Hyperliquid can be offered in the countries the app is used from is still to be checked.
  - **Wallets**: keep Privy, which already holds the Stryke wallet and has a Hyperliquid recipe with signing policies. Turnkey is the fallback if Privy's policies are too coarse. Hyperliquid signs with an EVM key, so there is a second key to hold, and funding it from Solana is the awkward part.
  - **Agent orders**: a sentence such as "open a 4x long, stop at -30%, trim 75% at +200%" becomes a plan card (market, leverage, size, liquidation price, stop, trim) that the person approves by signing. The stop and the trim are placed as Hyperliquid's own orders when the position opens, so nothing has to keep running here, and the agent holds no standing permission. The language model never decides the numbers: limits on markets, leverage and size are enforced in code. A standing permission is Auto mode, which stays separate.
  - **Percentages**: a plan has to say whether -30% means the money put in (a 7.5% price move at 4x) or the price. The default is the money put in.
  - **Order of work**: paper perps are built (see Paper perps). Next, read-only positions and alerts for a real Hyperliquid account, then live.
