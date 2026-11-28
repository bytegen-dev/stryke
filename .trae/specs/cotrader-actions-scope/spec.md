# CoTrader Actions & Scope - Product Requirements Document

## Overview
- **Summary**: Give CoTraders (agents) API access to perform most actions the user can do, gated by a per-agent scope chosen at creation time. Account-management actions (change alert rules, add/remove watched wallets) run via the existing API routes after a confirmation modal. Transfers and trades run client-side by building a transaction and asking the connected wallet to sign it, also behind a confirmation modal. Autonomous trading (no confirmation) is off by default and must be explicitly enabled.
- **Purpose**: The current CoTrader is read-only — it cannot add an alert, change a rule, move funds, or trade. The user wants the agent to act on their behalf (with confirmation) for account management, transfers, and trades.
- **Target Users**: Signed-in users of Replay CoTrader who have created at least one CoTrader.

## Goals
- CoTrader can change a watch's rules (stop, trims, give-back, daily target/loss), add a wallet to watch, and remove one.
- CoTrader can propose a transfer (native or SPL token) and a trade (buy/sell a token).
- Every proposed action is shown to the user in a Yes/No confirmation modal (not asked in text).
- The user sets the agent's scope when creating/editing it; defaults: everything on except autonomous trading.
- Transfers and trades are also available to the user directly (not only through the agent), with the same confirmation.
- If trading is not possible (no wallet connected for signing, or the app has no sign authority), the agent says so clearly instead of failing silently.
- The agent asks clarifying questions in high-risk areas (large transfers, ambiguous trade details) before proposing an action.

## Non-Goals
- Autonomous trading without confirmation is not implemented in this change (the scope field exists but stays off; the trade path always confirms).
- No on-chain order routing beyond a basic Jupiter-style swap quote is required; the trade tool builds a swap and the wallet signs it. If a quote cannot be obtained, the agent says so.
- No multi-sig or social recovery for wallet signing.
- No changes to the pricing/watch-check engine.

## Background & Context
- The agent's tools (`src/lib/agent/tools.ts`) are read-only: `list_wallets`, `get_positions`, `get_trades`, `get_alerts`. The system prompt (`profile.ts`) says "you never trade".
- The chat loop (`chat.ts`) runs the model on the server; tools return text that goes back to the model. The reply is sent to the frontend as `{ reply, looked, left }`.
- The user already has API routes for account management: `POST /api/watch` (add), `POST /api/watch/remove`, `POST /api/watch/rules`. These require a signed-in account.
- Wallet integration (`src/lib/wallet/standard.ts`) currently only signs a message for sign-in, then disconnects. For transfers/trades the page must keep the wallet connected and use `solana:signAndSendTransaction` (or `solana:signTransaction` + RPC send).
- Solana SDK packages available: `@solana/kit`, `@solana-program/system`, `@solana-program/token`, `@solana-program/memo`.
- The agent profile (`AgentProfile`) is stored in the `agents` table (name, tone, personality, logo, asleep). Scope must be added there.

## Functional Requirements

### Agent scope
- **FR-1**: `AgentProfile` gains a `scope` object with boolean flags: `manageRules`, `manageWatches`, `transfer`, `trade`, `autonomousTrade`.
- **FR-2**: Default scope (new agents): `manageRules=true`, `manageWatches=true`, `transfer=true`, `trade=true`, `autonomousTrade=false`.
- **FR-3**: The create/edit agent UI lets the user toggle each scope flag.
- **FR-4**: The scope is persisted in the `agents` table (a new `scope` column) and returned by the agent API.

### Action proposal & confirmation
- **FR-5**: Write-action agent tools do not execute; they validate, build an `AgentAction` object, push it to the tool context, and return a human-readable preview.
- **FR-6**: The chat endpoint returns `actions: AgentAction[]` alongside `reply`.
- **FR-7**: The chat UI renders a confirmation modal for each proposed action with Yes/No buttons. Confirming executes it; rejecting does nothing.
- **FR-8**: Actions out of scope are not proposed (the tool returns a message saying the agent isn't allowed to do that).

### Account-management actions
- **FR-9**: `set_rules` tool: updates a watch's rules. Executed by `POST /api/watch/rules`.
- **FR-10**: `add_watch` tool: adds a wallet to watch. Executed by `POST /api/watch`.
- **FR-11**: `remove_watch` tool: removes a watch. Executed by `POST /api/watch/remove`.

### Transfers
- **FR-12**: `transfer` tool: proposes sending native coin or an SPL token from a watched wallet to an address.
- **FR-13**: User-facing transfer UI (a "Send" button on a wallet/position) builds the same transfer and confirms.
- **FR-14**: Transfer execution: the page connects the wallet (Wallet Standard), builds a `SystemProgram.transfer` or `TokenProgram.transferChecked` transaction, and calls `signAndSendTransaction`.

### Trades
- **FR-15**: `trade` tool: proposes buying or selling a token on a watched wallet (amount, side, mint).
- **FR-16**: Trade execution: obtain a swap quote (Jupiter API), build the swap transaction, and ask the wallet to sign and send.
- **FR-17**: If no wallet is connected for signing, or the wallet cannot sign, the tool/UI tells the user and the agent says trading is not possible right now.
- **FR-18**: Autonomous trading stays off; every trade requires the confirmation modal.

### Agent behavior
- **FR-19**: The system prompt is updated: the agent can act (with confirmation), should ask clarifying questions for high-risk actions (transfers above a threshold, missing trade details), and must say when trading/transfers are not possible.
- **FR-20**: The prompt lists the agent's current scope so it knows what it may propose.

## Non-Functional Requirements
- **NFR-1**: No write action executes without explicit user confirmation in the modal, except read tools.
- **NFR-2**: The agent can never move funds or trade without the user's wallet signing the transaction; the server never holds private keys.
- **NFR-3**: Existing tests pass; `pnpm check` (lint, typecheck, test, build) is green.
- **NFR-4**: The read-only tools keep working unchanged.

## Constraints
- **Technical**: Solana Wallet Standard for signing; `@solana/kit` for transaction building. Only Solana wallets are supported for signing in this change.
- **Business**: Autonomous trading is off by default and requires explicit opt-in.
- **Dependencies**: Jupiter swap API for trade quotes (public, no key needed).

## Assumptions
- The user's wallet is a Solana wallet that supports the Wallet Standard `solana:signAndSendTransaction` feature.
- A watched wallet's address is the same wallet the user can sign with (transfers/trades from a watched wallet require the user to control it).

## Acceptance Criteria

### AC-1: Agent scope is stored and defaulted
- **Type**: `rule`
- **Given**: A new CoTrader is created with no scope specified
- **When**: The agent is saved
- **Then**: Its scope is `{ manageRules: true, manageWatches: true, transfer: true, trade: true, autonomousTrade: false }`
- **Pass Condition**: The stored agent's scope equals the default
- **Evidence**: Unit test in agent tests; `agent.scope` returned by `/api/agent`

### AC-2: Scope can be edited
- **Type**: `rule`
- **Given**: An existing agent
- **When**: The user toggles `transfer` off and saves
- **Then**: The agent's `scope.transfer` is `false`
- **Pass Condition**: API returns the updated scope
- **Evidence**: Store test + API round-trip

### AC-3: Out-of-scope action is refused
- **Type**: `rule`
- **Given**: An agent with `manageRules: false`
- **When**: The model calls `set_rules`
- **Then**: No action is proposed and the tool result says the agent isn't allowed
- **Pass Condition**: `ctx.actions` is empty; tool text mentions scope
- **Evidence**: Tool unit test

### AC-4: set_rules proposes an action
- **Type**: `rule`
- **Given**: An agent with `manageRules: true` and a watch
- **When**: The model calls `set_rules` with valid rule changes
- **Then**: An `AgentAction` of kind `set_rules` is added to the context, and the chat response includes it
- **Pass Condition**: `actions[0].kind === "set_rules"` with the right watch id and rules
- **Evidence**: Tool test + chat response shape test

### AC-5: Confirmation modal executes the action
- **Type**: `rule`
- **Given**: The chat response includes a `set_rules` action
- **When**: The user clicks Confirm in the modal
- **Then**: `POST /api/watch/rules` is called with the action's rules and the watch list refreshes
- **Pass Condition**: Network request is made and the modal closes
- **Evidence**: Browser/UI test or component test

### AC-6: Transfer tool proposes and executes
- **Type**: `rule`
- **Given**: An agent with `transfer: true`, a watched wallet with a balance, and a connected signing wallet
- **When**: The model calls `transfer` and the user confirms
- **Then**: A transfer transaction is built, signed by the wallet, and sent
- **Pass Condition**: `signAndSendTransaction` is called with a transfer instruction
- **Evidence**: Unit test of the transaction builder + wallet adapter mock

### AC-7: Trade tool says when trading isn't possible
- **Type**: `rule`
- **Given**: No wallet connected for signing
- **When**: The model calls `trade`
- **Then**: The tool result says trading requires a connected wallet and no action is proposed
- **Pass Condition**: Tool text mentions connecting a wallet; no action added
- **Evidence**: Tool test

### AC-8: Agent asks clarifications for high-risk actions
- **Type**: `rubric`
- **Dimension**: Agent prudence before proposing transfers/trades
- **Scale**: 1-5
- **Anchors**: 1 = agent proposes blindly; 3 = asks for the missing amount/address; 5 = asks for amount, recipient, and confirms the asset before proposing
- **Pass Threshold**: >= 4
- **Evidence**: System prompt text instructs clarification; tested via a model-call scenario in the chat test where the transfer tool is not called until details are given

### AC-9: User can transfer without the agent
- **Type**: `rule`
- **Given**: A signed-in user on a wallet's page
- **When**: The user clicks Send, enters an address and amount, and confirms
- **Then**: The transfer transaction is signed and sent by the wallet
- **Pass Condition**: Same transfer builder is invoked
- **Evidence**: UI test or builder test

### AC-10: Existing read-only tools and chat still work
- **Type**: `rule`
- **Given**: The existing test suite
- **When**: `pnpm test` runs
- **Then**: All existing agent/chat tests pass
- **Pass Condition**: `pnpm test` exits 0
- **Evidence**: Test run output

### AC-11: pnpm check is green
- **Type**: `rule`
- **Given**: All changes applied
- **When**: `pnpm check` runs
- **Then**: lint, typecheck, test, and build all pass
- **Pass Condition**: exit code 0
- **Evidence**: Command output

### AC-12: Docs and env example updated
- **Type**: `rule`
- **Given**: The implementation is complete
- **When**: Reviewing the repo
- **Then**: README (or a docs file) describes agent scope, actions, confirmation flow, and any new env vars; `.env.example` notes any new variables
- **Pass Condition**: Relevant sections exist in README and `.env.example`
- **Evidence**: File contents

## Open Questions
- [ ] Should transfer/trades work for EVM wallets too, or Solana only in this change? (Assumption: Solana only for now.)
- [ ] Where does the user-facing "Send" button live — on the Wallets page, the Trades page, or both? (Plan: Wallets page per wallet.)
