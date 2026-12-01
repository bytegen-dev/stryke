# Making the demo video

A guide for recording the demo an employer asked for (Solana / full-stack developer role). About five minutes, one screen recording with your voice. It shows the product in two minutes and spends the rest on how it is built, because that is what is being hired.

## What the employer is judging

Not whether the app is pretty. They want to know:

1. **Can you ship something real?** A product with users' wallets, auth, a database, background jobs, a UI.
2. **Do you understand Solana?** Accounts, PDAs, signing, transactions, what runs on-chain and what does not.
3. **Do you think about security?** What can go wrong, and what limits the damage.
4. **Do you work like an engineer?** Tests, branches and pull requests, a check that has to pass, honest notes about what is unfinished.
5. **Can you explain it?** Clear, calm, specific. No hype.

Everything in the script is picked to answer those five.

## The one-sentence pitch

"Replay CoTrader watches a Solana wallet against its owner's own rules and tells them when one is met. It never trades for them, and I built the whole thing: the Next.js app, the sync engine, and an Anchor program for paper trading on devnet."

Say "I built" only about what you did. Be ready to explain any file in the repo.

## Before you record

Do this the day before, then again an hour before.

**The app**
- Use the deployed app (`app.replay.money` or yours): real speed, no dev overlay. Check the scheduler (`/api/cron/check`) returns 200 and the Helius webhook is set. If you must use `pnpm dev`, restart it first.
- Have the **repo open in your editor** in a second window, with these files ready in tabs: `anchor/programs/paper-trading/src/lib.rs`, `quote.rs` and `instructions/user_trade.rs`, `src/lib/paper/message.ts`, `src/lib/cotrader/rules.ts` and `.github/workflows/pr-check.yml`. Set the editor font large (18 to 20 pt) and the theme dark.
- Have a terminal ready to run `cargo test` in `anchor/` and, separately, `pnpm check`. Run both once beforehand so they are quick (cached) and you know they pass.

**The account**
- 2 or 3 watched wallets with real positions and some history, named in plain words. Use **Hide balances** if you do not want amounts shown.
- A CoTrader with a name and picture. Ask it a question beforehand: the free model can be slow, so have a backup model connected.
- One alert that has already fired, and a rule set on at least one wallet.
- A paper account with test SOL, **reset** so it starts clean. Do one trade the day before so the first one on camera is not the first ever.

**The screen**
- 1920 x 1080 (or 1440 x 900), 100% zoom, a fresh window, no bookmarks bar, no other tabs. Do Not Disturb on. Hide anything private (emails, other windows).
- One look for the whole video. The **Black** theme with the default mint accent reads best on video.
- Record with QuickTime, OBS or Screen Studio (its automatic zoom helps with small text and code). Use a decent microphone, in a quiet room.

## The script (about 5 minutes)

Each beat: what to show, what to say, what can go wrong.

### 0:00 Introduce yourself and the project (25 s)
**Show:** the Overview, signed in.
**Say:** your name, the role you are applying for, then the pitch above. "I will show what it does for two minutes, then how it works."
**Watch for:** starting with a loading screen. Wait for numbers.

### 0:25 What it does (95 s)
**Show, in this order:**
1. **Wallets**: one wallet open, its positions, then the rules (stop alert, give-back, trim plan, daily target and loss limit). Change a value and save.
2. **Sync**, then the **alerts** bell and an alert; click the coin name to land on its token page.
3. **The CoTrader**: ask "Which of my positions is down the most?"

**Say:** "Each wallet has its own rules, and each rule fires once, never repeatedly. The first sync is silent so adding a wallet does not flood you. The CoTrader reads what the app has stored. Its tools are read-only: it cannot move anything, and the only action it can take is to suggest a paper trade that you approve."
**Watch for:** a slow sync or a slow answer. Press Sync and ask once beforehand, and cut long waits.

### 2:00 Paper trading, end to end (60 s)
**Show:** `/paper`, search a token, its page, **Buy**, the dialog, Proceed, the wallet approving, the position appearing.
**Say:** "Paper trading is an on-chain program on devnet. Prices are real mainnet prices, signed by my server per trade. I will show the contract next."
**Watch for:** the wallet approval taking a few seconds. Say what is happening instead of waiting silently.

### 3:00 Under the hood (100 s) — the most important part
**Show:** the editor, in this order, spending about 25 seconds on each.
1. **The architecture in one sentence**, with a quick sketch you draw beforehand (the README has no diagram): browser, Next.js routes, Postgres, Helius, the Anchor program on devnet.
2. **`quote.rs`**: "A trade carries an ed25519 signature in the instruction right before it. The program reads the instructions sysvar, checks the signer, that every field matches the trade (wallet, token, side, trade number) and that it has not expired. So a price works once, for that trade."
3. **`user_trade.rs`**: "FIFO lots in the account, rounding that never favours the trader, and an error for every way it can fail."
4. **Tests**: run `cargo test` in `anchor/` (LiteSVM) and point at the test that pins the signed bytes to the same layout in Rust and TypeScript.

**Say the design choices out loud**, because that is the evidence: why a server-signed price (devnet has no markets), why an upgradeable program and who holds the key, why a vault with a per-day cap for test SOL.
**Watch for:** reading code line by line. Show it, say the idea, move on.

### 4:00 How you work (45 s)
**Show:** `pnpm check` (lint, typecheck, tests, build) passing, then the GitHub pull requests list and one PR with its template, then `.github/workflows/pr-check.yml`.
**Say:** "Nothing goes straight to main. Work is on a branch, `pnpm check` must pass, and a pre-push hook enforces it. I did a security review of the contract before deploying it and added a daily cap on test SOL claims because of it."

### 4:45 Close (15 s)
**Say:** what is unfinished, honestly, in one breath: "Not built yet: a Telegram bot and trading within limits you sign. Next I would <your own next step, for example monitoring for the sync jobs>." Then the live link and the repo link, and thank them.

## Questions to be ready for

Rehearse short answers (30 seconds each) to:

- Why Anchor? Why not a program without a framework?
- Why does the server sign prices, and what stops a user from forging one?
- What happens if the price signer key leaks? What if the upgrade key does?
- How do you prevent a double claim of test SOL?
- How does the sync engine avoid reading the same wallet twice?
- What would you do differently with more time?
- How did you build it, and which tools did you use? Answer honestly, including any AI tools, and be able to explain every part. Saying what you decided and why is what matters.

## What to say about what is not done

- Say what is not built (Telegram, trading within limits, billing). Do not hide it, do not apologize for it.
- Do not call paper trades real: real prices, practice SOL, devnet.
- Some recent screens have not been checked by eye by the person who built them, so **run the whole script once** before recording. Riskiest: the paper trading flow (open account, trade, Reset account), the docked chat, the Black theme and accent colors. A paper trade with a Replay (Privy) wallet on the live site has not been tried end to end by anyone: do one yourself first. If something looks wrong, leave it out and fix it afterwards.

## Recording and editing

- Write the words, then record one beat at a time. Speak slower than feels natural.
- Move the pointer slowly and stop on what you describe. Zoom into small text and code.
- Cut waits longer than two seconds. Add short captions for the key claims ("read-only", "devnet only", "signed per trade").
- Keep it under five minutes. Export 1080p and watch it once on a phone.
- Upload as an **unlisted** video (YouTube or Loom), so the link works without an account.

## What to send with it

A short message, not an essay:

> Thanks for asking. Here is a five-minute demo: <video link>. It shows the app, then how it is built. Live app: <app link>. Code: <repo link> (the README explains how it works and how to run it; the paper trading contract is under `anchor/`). Happy to walk through any part.

Before you send it: the repo is public (or the employer has access), the README opens well, no secrets or `.env` files are in it, and the live link works while signed out (they will see the sign-in card, so say in the message how to try it: email or Google sign-in works with no extension).

## Pre-flight checklist

- [ ] Deployed app up; scheduler and webhook working
- [ ] Demo account ready: wallets synced, an alert, a rule, the CoTrader answers
- [ ] Paper account reset and funded; one test trade done earlier
- [ ] Editor tabs open (contract, tests, workflow); `cargo test` and `pnpm check` pass
- [ ] Black theme, mint accent; no private data on screen; Do Not Disturb on
- [ ] Script on a second screen; one full rehearsal done
- [ ] Repo public and clean; README opens well; links tested signed out
