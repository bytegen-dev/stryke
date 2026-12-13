# Demo account

One practice account per Solana wallet, kept on the paper trading program on devnet: $10,000 for spot and a separate $10,000 for perps. It replaces paper SOL, pUSD and the server's paper perps, which are dropped (no migration).

## What a person sees

- "Paper" is called "Demo" everywhere. The screen moves from `/paper` to `/demo` (the old address redirects).
- Two balances, shown in dollars: spot "$10,000" and perps "$10,000". They are kept apart, so a loss on one never spends the other (decided on 2026-12-05; at first they were one).
- Spot: any token on Solana, Ethereum, Base, BNB Chain or Arbitrum, bought and sold in dollars.
- Perps: Hyperliquid's markets, with margin taken from the perps balance.
- One Reset puts both back to $10,000.
- Each order is a devnet transaction: about 1 to 2 seconds, while the dialog shows it is waiting. The first order opens the account in the same transaction.
- The P&L card can still show the token's native currency (SOL, ETH, BNB), converted at today's rate.

## On the program

One account per wallet at the seeds `demo` + wallet:

| Field | |
|---|---|
| balance | spot dollars with 6 decimals, starts at 10,000 |
| perp_balance | perps dollars with 6 decimals, starts at 10,000; in the bytes that were reserved, so accounts made before it keep their layout |
| perps_funded | whether perp_balance has had its start; an older account gets it on its first perps trade, and its open positions close into it |
| trade_count | counts the person's orders; each signed price names the number it is for, so it works once |
| keeper_count | counts the keeper's settles, so its signed prices also work once and never clash with an order in flight |
| reset_count | |
| holdings, up to 20 | one per token: the token's key, amount, cost (average cost, not first in first out), decimals, opened at |
| perp positions, up to 12 | market, side, leverage, size, size at open, entry, margin put in, margin now, opening fee, funding paid, maintenance rate, stop, up to 4 take profits, opened at, funding counted at |

About 3.3 KB, so opening it costs about 0.024 test SOL of rent. The 0.05 test SOL a Stryke wallet gets covers it, and thousands of orders.

Token key: a Solana token is its mint. A token on an EVM chain is the chain's name in 12 bytes, then its 20-byte address, as now for pUSD.

Units: dollars with 6 decimals, prices with 12 decimals (so a token at $0.00000001 still has 4 digits), perp sizes with 8. Token amounts are 64-bit, so every token is counted in at most 6 decimals (an 18-decimal token would overflow at about 18 whole tokens).

### Signed prices

The server signs prices only. What the person chose (amount, leverage, stop, take profits, how much to close) is in their own signed instruction.

- **Spot:** tag, program, trader, token key, side, decimals, price, trade number, expiry. As today, with a new tag.
- **Perps:** tag, program, trader, market, action, fill price, mark price, oracle price, hourly funding rate, the market's highest leverage, its size decimals, the nonce, expiry. The fill price is the book's price for this side, as today.

### Instructions

- `user_init_demo_account`, `user_reset_demo_account`
- `user_buy` and `user_sell`: spot, with a signed spot price.
- `user_open_perp`: opens a position, or adds to one on the same side at the same leverage.
- `user_close_perp`: closes a share, or all of it.
- `user_set_perp_exits`: changes the stop and take profits. No price is needed: they are checked against the entry and the liquidation price.
- `keeper_settle_perp`: anyone may send it with a price the server signed. It counts funding since it was last counted, then liquidation, the stop and the take profits, against the mark price.

Opening and closing settle the position first in the same instruction, as the server does today. The rules (taker fee 0.045%, $10 minimum, isolated margin, maintenance at half the margin at the highest leverage, funding paid by longs when the rate is positive) are the ones in `src/lib/perps/paper.ts`, moved into the program.

Every change emits an event. History is read from the account's transactions, as the paper history is now.

The claim instruction and the vault stay. The pSOL and pUSD instructions and the old account types are removed.

## On the server

- `/api/paper/price` signs a spot price, and `/api/paper/perp-price` a perps price with the market's book, mark, oracle and funding from Hyperliquid.
- The keeper runs in the cron. It reads every demo account with open perps, works out from Hyperliquid's prices which positions are liquidated, stopped or past a take profit, or haven't had funding counted for an hour, and sends `keeper_settle_perp` for those. The relayer pays the network fee.
- The server's paper perps store, its route and its settle in the cron are removed. Live perps on Hyperliquid are untouched.
- The CoTrader reads the demo account and suggests trades in it. The person still approves each one.

## Order of work

1. Program, with LiteSVM tests for every rule above.
2. Typed client and message builders, checked against the program's bytes.
3. Price signing and the keeper.
4. Screens: Demo, the token's Demo section, Perps in demo mode, history, P&L cards, the CoTrader's tools.
5. Deploy to devnet (an upgrade of the same program, with `--arch v3`). The upgrade authority's key is needed for this.

## Predictions

A second account per wallet at the seeds `predict` + wallet, with its own $10,000, so predictions never spend spot or perps dollars. The questions, their prices and their results are Polymarket's.

- `user_init_predict_account` (the first order does it), `user_reset_predict_account` (sent with the demo reset).
- `user_buy_predict` and `user_sell_predict`: shares and prices have 6 decimals. The server signs Polymarket's ask (to buy) or bid (to sell) for one trader, question, side and trade number; the order does not move the price. A memo in the same transaction says what it was.
- `keeper_settle_predict`: once Polymarket has resolved a question, the server signs the result and anyone may send it. A winning share pays $1, a losing one nothing, and each pays $0.50 when a question is called off. The page asks for it when it shows a resolved holding (`/api/predict/settle`).
- Up to 20 holdings (a question's yes and no count apart).
