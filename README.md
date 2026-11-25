# Replay CoTrader

The app side of Replay, meant for `app.replay.si`. Replay (the other project, `../dca-checker`) shows what you fumbled; this is the CoTrader that learns from it: it watches your trades with you, scores the calls in the chats you give it, and tells you when your own rules say to act. Later it can trade for you, inside limits you sign, through Merrymen.

> You can't change the past. You can learn from it.

## What is here

- **Call scorecard** (`/calls`): upload a Telegram chat export and see how every coin called in it turned out, who calls well, and which exit rule worked best. The chat is read in the browser; only coin addresses, call times and caller names go to the server (`src/lib/trade/`, `src/components/CallScorecard.tsx`, `src/app/api/calls/price`).
- **Sign-in** (`src/lib/auth/`, `src/app/api/auth/`, `src/components/ConnectButton.tsx`): connect a Solana wallet and sign a short message (no transaction, no cost). The message names the site, the wallet and a nonce, expires in five minutes and works once; the server checks the ed25519 signature, makes the wallet's account the first time, and starts a signed, HttpOnly session cookie that lasts 30 days. Wallets are found through the Wallet Standard (Phantom, Solflare, Backpack and most others), so only a wallet in the same browser works.
- **Email and Google sign-in** (`src/lib/privy/`, `src/lib/auth/privyLogin.ts`, `src/components/PrivyFlow.tsx`, `/api/auth/privy`): follows Merrymen's pattern with Privy. A person with no wallet extension signs in with email or Google and gets an embedded Solana wallet. TWO PROOFS are required: a Privy access token the server verifies (the person's DID, with the app id checked as well as the signature), and the embedded wallet's signature over a challenge this server issued. The DID then decides the account (a login always returns the same account, and cannot take a wallet whose account belongs to another login). It only appears when `NEXT_PUBLIC_PRIVY_APP_ID` is set and well-formed; a mistyped id leaves the wallet sign-in working. Privy's start-up has no deadline of its own, so the button gives up after 15 seconds with a plain message. Signing out also ends the Privy login. The Privy and Solana package versions are pinned to the ones Merrymen runs.
- **Accounts and credits** (`src/lib/accounts/`, `src/lib/credits/`, `src/lib/db/schema.ts`): an account per wallet, and an append-only credits ledger with holds, settling and idempotency keys. It has a version in memory and one on Postgres; both run the same test suite, and the Postgres one is tested on a real engine (PGlite). The tables are created on first use (`ensureSchema`).
- **Shared price lookup** (`src/lib/prices/`): Birdeye first, GeckoTerminal after, saved per coin in the database. Copied from Replay; see below.

- **The CoTrader's rule engine** (`src/lib/cotrader/`): positions and your own rules (stop alert, trim levels, give-back, daily target and loss limit) in, once-only alerts out. It holds you to rules you set; it never says "you should sell" and never sells.
- **Wallet watching** (`src/lib/watch/`, `src/app/api/watch/`, `/watch`): watch any wallet you prove you control, by connecting it and signing a short message made for watching (up to three per account; a watch message cannot be used to sign in, or the other way round). A check reads only the transactions newer than the last one (Helius), rebuilds what the wallet holds from its whole trade record (first in, first out; airdrops held at zero cost), values it, runs your rules and stores any new alerts. The **first check of a wallet is silent**, so connecting does not flood you with alerts about old holdings; from then on a new trade shows up as "Watching ..." and rules speak when met. Dust and worthless airdrops are not watched. The page checks on open and every minute while it stays open, and can show browser notifications while open.

- **Alerts that reach you** (`src/lib/push/`, `src/app/api/push/`, `public/sw.js`, `public/manifest.webmanifest`): web push, so an alert shows as a notification with the app closed. The app is installable (a manifest and a small service worker that only shows notifications and opens the app when tapped; it caches nothing). On iPhone, push only works once the page is added to the Home Screen. Subscriptions are saved per account; a browser the push service says is gone is forgotten; a batch of alerts is folded to at most three notifications.
- **A scheduler** (`/api/cron/check`): checks the watched wallets that are due (never checked, or not for 50 seconds), so price-driven rules alert with the page closed. It needs `CRON_SECRET` and is never open. Call it every minute: Vercel Cron does it on a plan that allows minute-level cron (it sends the secret itself), or any scheduler that can send the header (cron-job.org, for instance).
- **Real-time detection** (`/api/webhooks/helius`, `src/lib/watch/webhook.ts`): Helius watches the wallets for us and tells the app within seconds when one has a transaction; the check that is already there reads what it was. It needs `HELIUS_WEBHOOK_SECRET` (Helius sends it back as the Authorization header; it does not sign messages) and `NEXT_PUBLIC_SITE_URL` set to the public https address. The webhook's wallet list is kept in step when a wallet is added or removed (each change costs Helius credits, so it only changes when the list differs).

Not built yet: coin names (positions show the shortened address), "position closed" alerts, chat commands, the Telegram bot, holder watch, billing, auto mode.

## Going live: what has to be set

`AUTH_SECRET`, `DATABASE_URL`, `HELIUS_API_KEY`, `NEXT_PUBLIC_PRIVY_APP_ID` and `PRIVY_APP_SECRET` (for email and Google sign-in) (and `BIRDEYE_API_KEY` for faster prices), `NEXT_PUBLIC_SITE_URL` (public https), `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET` with a scheduler calling `/api/cron/check`, and `HELIUS_WEBHOOK_SECRET`. Each feature works without the ones it does not need and says so when it is not set up. Real delivery of a push to a phone, and Helius calling the webhook, can only be tried on a deployed address: both were tested here against stand-ins, not the real services.

## Run it

```bash
pnpm install
pnpm dev        # http://localhost:3200
pnpm test       # node's test runner, no network
pnpm typecheck && pnpm lint
```

Copy `.env.example` to `.env.local`. `HELIUS_API_KEY` is needed for wallet watching (without it the check route answers 503). Without `BIRDEYE_API_KEY` prices come from GeckoTerminal alone (slower, tighter limits). Without `DATABASE_URL`, development keeps accounts, watched wallets, alerts and notification subscriptions in a local Postgres (PGlite) in `.data/postgres`, so they survive a restart; production needs a Neon `DATABASE_URL`. `AUTH_SECRET` (32 or more characters) signs sessions and sign-in messages: it must be set in production, and locally without one a temporary secret is made for each run, which signs everyone out on restart, so set one in `.env.local` too.

## How it relates to Replay

This started as a copy of Replay's foundation (theme, a few UI components, the price lookup) so the two share a look. The price code in `src/lib/prices/` exists in both projects: a fix to one has to be made in the other until it is pulled out into a shared package, which should happen when the wallet trade parsing is needed here too.

## Decisions still open

- Payments: cards, crypto, or both. The ledger is built so either can credit it.
- Plans and what each credit costs (scoring a call, a model reply, an alert).
- Email for receipts (accounts have an optional email field; nothing sets it yet).
- A sign-in message is shown to the user as plain text, so a look-alike site could ask for the same signature. The `solana:signIn` Wallet Standard feature checks the site against the wallet's own record; it is worth adopting.
- Where the always-on monitoring runs (webhooks plus a scheduler; probably a small worker, not only serverless functions).
