# Making the demo

A guide for recording a short screen demo of Replay CoTrader (about four minutes). It assumes the viewer is technical and has never seen the app: a hiring manager, a hackathon judge, an investor. If the audience or length is different, keep the order of the beats and cut from the end.

## What the demo has to prove

One sentence for the opening: **"Replay CoTrader watches your Solana wallet against your own rules, and tells you when one is met. It never trades for you."**

The viewer should leave knowing three things:

1. **It is useful today.** A real wallet, real positions, rules that fire, alerts that reach you.
2. **It is built carefully.** Read-only AI, signed messages instead of keys, a smart contract that cannot be abused.
3. **It is fun to use.** Paper trading, themes, the docked chat.

Do not claim what is not built (see the end). Saying "this is coming soon" on screen is better than a feature that fails.

## Before you record

Do all of this the day before, then once more an hour before.

**The app**
- Run the deployed app, not the dev server (no dev overlay, real speed). Use `app.replay.money` or your own deployment.
- Check the live checks: the scheduler (`/api/cron/check`) returns 200, the Helius webhook secret is set, push notifications are on.
- If you must use `pnpm dev`: restart it first (a stale server shows old styles) and close the Next.js dev indicator.

**The account**
- Sign in with the account you will use on camera. Make sure it has:
  - 2 or 3 watched **wallets with real positions** and a few days of history, named in plain words ("Main", "Degen"). Pick wallets you are happy to show; turn on **Hide balances** only if you do not want amounts seen.
  - A **CoTrader** with a good name and picture. Ask it one question beforehand to be sure the chat answers (the free model can be slow or rate limited; have a backup model connected).
  - At least one **alert** in the list that you can point to (set a loose stop alert on a wallet a day earlier so one has fired), and a rule set on at least one wallet.
- **Paper trading**: use a wallet with test SOL. If its account has old trades, press **Reset account** so the demo starts clean (100 paper SOL, no positions). Do not make the first trade on camera if you have never done it: do one the day before and reset again.
- Make a clean Replay (Privy) wallet if you want to show the "no extension needed" sign-in.

**The screen**
- Browser at 1440 x 900 (or 1920 x 1080), 100% zoom, a fresh window with no other tabs and no bookmarks bar. Hide the dock and turn on Do Not Disturb.
- Pick one look and keep it for the whole recording. **Black** theme with the default **mint** accent shows best on video. Change accent only if you want a beat on it.
- Close the chat and the dock before you start, and fold the sidebar open.
- Record in 60 fps if you can. Use QuickTime, OBS or Screen Studio; Screen Studio's automatic zoom helps with small text.
- For a phone beat, record the installed app (Add to Home Screen) separately and cut it in.

## The script

Times are targets. Every beat has what to show, what to say, and the one thing that can go wrong.

### 0:00 Hook (15 s)
**Show:** the Overview, already signed in.
**Say:** the one-sentence opening, then "I'll show the whole thing in four minutes."
**Watch for:** an empty Overview. If the numbers are still loading, wait: do not start talking over skeletons.

### 0:15 Sign in (20 s)
**Show:** sign out, then the sign-in card, then **Continue with email or Google**. Cut to signed in.
**Say:** "Email or Google gives you an embedded Solana wallet, so there is no extension to install. A wallet extension works too, through the Wallet Standard. Signing in costs nothing and sends no transaction."
**Watch for:** the Privy popup. Do this beat in advance and cut it; do not wait for email codes on camera.

### 0:35 Wallets and rules (50 s)
**Show:** Wallets screen, one wallet card open: positions, then the rules form (stop alert, give-back, trim plan, daily target and loss limit). Change one value and save.
**Say:** "Each wallet has its own rules. A rule fires once for a position, never repeatedly. The first sync is silent, so adding a wallet does not flood you with alerts."
**Show next:** the Sync button, then the three-dot menu, then Recap.
**Watch for:** a sync that takes long. Press Sync before recording so it only needs a moment.

### 1:25 Alerts and the CoTrader (50 s)
**Show:** the alerts bell, then an alert whose coin name links to the token page. Then open the chat and ask something specific: "Which of my positions is down the most?"
**Say:** "The CoTrader reads what the app has stored for you. Its tools are read-only: it cannot trade or move anything. The only thing it can do beyond talking is suggest a paper trade, and that needs your approval."
**Watch for:** a slow or failed answer. Ask the question twice in rehearsal and keep the version that works; or cut the wait.

### 2:15 Paper trading (80 s) — the technical highlight
**Show:** `/paper`. Hot card turning over, the search button, a token page (`/paper/token/...`), Buy, the dialog (token card, amount, summary), Proceed, the wallet approval, and the new position with its menu (Trade, Hide).
**Say:** "Paper trading runs on a smart contract I wrote with Anchor, on devnet only. Devnet has no real markets, so the price comes from the real mainnet price, and my server signs it for exactly one wallet, one token, one side and one trade number, good for a minute. The contract checks that signature, so a price works once, for that trade. I have tests in Rust and TypeScript pinning the signed bytes to the same layout."
**If you have 20 more seconds:** the vault. "A new wallet has no SOL to pay fees, so the program has a vault of test SOL: the wallet signs a message, the server checks it, and the program sends 0.05 SOL once. It is capped at 50 claims a day across everyone."
**Watch for:** the wallet approval taking a few seconds. Say what is happening ("the wallet is asking me to approve") rather than waiting silently.

### 3:35 Polish (20 s)
**Show:** `Cmd+K` search, the theme picker (Black), the accent color row, and the chat docked to the right side.
**Say:** "It has search across everything, themes with a custom accent, and the chat can dock as a sidebar."

### 3:55 Close (10 s)
**Show:** the Overview again.
**Say:** "That is Replay CoTrader. It watches, it tells, and you decide. Next is a Telegram bot and trading within limits you sign." End on a still frame with the URL.

## Talking points if you get questions

- **Why can it not trade?** By design. The CoTrader's tools only read. A wallet's keys never touch the server; every trade is approved in the person's own wallet.
- **How is the contract kept safe?** Prices are signed per trade and expire. Test SOL is claimed once per wallet and capped per day. The relayer only pays fees. The vault holds test SOL, worth nothing. The program is upgradeable, so the upgrade key must stay safe.
- **How do prices work off-chain?** DexScreener for current prices, with candle sources as a fallback. A token with no pool that has real liquidity has no price, and says so.
- **Where does it sync from?** A scheduler every minute, a Helius webhook, the Sync button, and once when the app opens.

## Recording and editing

- Write the words first, then record in one take per beat. Speak slower than feels natural.
- Move the pointer deliberately and stop on what you are describing. Zoom into small text.
- Cut every wait longer than two seconds. Add captions for the key claims ("read-only", "devnet only", "approved in your wallet").
- Keep it under four minutes. A 60 second cut (Overview, an alert, one paper trade) is worth making for social posts.
- Export 1080p with the audio normalized. Watch it once on a phone before sharing.

## Pre-flight checklist

- [ ] Deployed app reachable; scheduler and webhook working
- [ ] Signed in with the demo account; wallets synced a minute ago
- [ ] One alert and one rule visible; the CoTrader answers
- [ ] Paper account reset and funded; one test trade done earlier
- [ ] Black theme, mint accent, balances shown the way you want
- [ ] Do Not Disturb on; no other tabs; no private data on screen
- [ ] Script printed or on a second screen
- [ ] A backup take of the beats most likely to fail (sign-in, chat, wallet approval)

## What not to say

- Do not say it **trades for you** or has **auto mode**. Trading within limits, a Telegram bot and rooms are not built (the sidebar lists them as coming soon).
- Do not call paper trades **real**. They use real prices, but the money is practice SOL on devnet.
- Do not promise **always-on** alerts without saying what runs them: the scheduler and webhook must be live on the day.

## Know before you record

Several recent screens have not been checked by eye by the person who built them, so run the whole script once, start to finish, before recording. The riskiest beats are the paper trading flow (opening an account, a trade, Reset account), the docked chat, and the Black theme and accent colors. A trade made with a Replay (Privy) wallet on the live site has not been tried end to end by anyone yet: do one yourself first. If something looks wrong, leave it out of the demo and fix it afterwards.
