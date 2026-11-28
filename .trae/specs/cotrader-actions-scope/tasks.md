# CoTrader Actions & Scope - Implementation Plan

## Task 1: Add AgentScope to the agent profile & store
- **Status**: `pending`
- **Priority**: high
- **Depends On**: None
- **Description**:
  - Define `AgentScope` interface and `DEFAULT_SCOPE` in `src/lib/agent/profile.ts`.
  - Add `scope` to `AgentProfile`, `cleanProfile`, and the `Agent` type.
  - Add a `scope` jsonb column to the `agents` table in `src/lib/db/schema.ts` (ALTER TABLE ADD COLUMN IF NOT EXISTS).
  - Update `createMemoryAgentStore` and `createSqlAgentStore` to read/write scope.
- **Acceptance Criteria Addressed**: AC-1, AC-2
- **Test Requirements**:
  - `rule` TR-1.1: `cleanProfile({})` yields `scope === DEFAULT_SCOPE`.
  - `rule` TR-1.2: `cleanProfile({ scope: { transfer: false } })` keeps `transfer: false` and the rest at defaults.
  - `rule` TR-1.3: SQL store round-trips scope on create and update.
- **Notes**: Existing agents (no column) fall back to `DEFAULT_SCOPE`.

## Task 2: Define AgentAction union & wire tools to propose actions
- **Status**: `pending`
- **Priority**: high
- **Depends On**: Task 1
- **Description**:
  - In `src/lib/agent/tools.ts`, define `AgentAction` union: `set_rules | add_watch | remove_watch | transfer | trade`, each with a `label` for the modal.
  - Add `actions: AgentAction[]` and `scope: AgentScope` to `ToolContext`.
  - Add write tools: `set_rules`, `add_watch`, `remove_watch`, `transfer`, `trade` to `TOOLS`.
  - Each write tool validates input, checks scope, builds an `AgentAction`, pushes to `ctx.actions`, and returns a human-readable preview string.
- **Acceptance Criteria Addressed**: AC-3, AC-4, AC-7
- **Test Requirements**:
  - `rule` TR-2.1: `set_rules` with `manageRules: false` adds no action and mentions scope.
  - `rule` TR-2.2: `set_rules` with valid rules pushes a `set_rules` action with correct watchId & rules.
  - `rule` TR-2.3: `trade` with no signing wallet returns "connect a wallet" and no action.
  - `rule` TR-2.4: `transfer` pushes a `transfer` action with amount, to, mint.

## Task 3: Surface actions from the chat loop & endpoint
- **Status**: `pending`
- **Priority**: high
- **Depends On**: Task 2
- **Description**:
  - In `chat.ts`, add `actions` to `ChatResult`; collect from `ctx.actions`.
  - In the chat route (`/api/agent/chat`), pass scope into `ToolContext`, pass an `actions` array, and return `actions` in the JSON response.
  - Update `systemPrompt` to mention the agent can act with confirmation, list the scope, and instruct clarifications for high-risk actions.
- **Acceptance Criteria Addressed**: AC-4, AC-8
- **Test Requirements**:
  - `rule` TR-3.1: chat response includes `actions` array (empty when only read tools used).
  - `rule` TR-3.2: system prompt contains the scope flags and the word "confirm".
  - `rubric` TR-3.3: prompt instructs clarification for transfers/trades; scale 1-5; threshold >= 4.

## Task 4: Confirmation modal in the chat UI
- **Status**: `pending`
- **Priority**: high
- **Depends On**: Task 3
- **Description**:
  - In `AgentChat.tsx` (`ChatThread`), parse `actions` from the chat response.
  - Render a `Modal` listing each proposed action (label + details) with Confirm / Reject buttons.
  - On Confirm for account-management actions, call the corresponding API route (`/api/watch/rules`, `/api/watch`, `/api/watch/remove`) and refresh the watches.
  - On Reject, close the modal.
- **Acceptance Criteria Addressed**: AC-5
- **Test Requirements**:
  - `rule` TR-4.1: A chat response with a `set_rules` action renders a modal with Confirm and Reject.
  - `rule` TR-4.2: Clicking Confirm fires `POST /api/watch/rules` with the action's payload.

## Task 5: Wallet signing adapter (connect + signAndSendTransaction)
- **Status**: `pending`
- **Priority**: high
- **Depends On**: None (independent)
- **Description**:
  - Add to `src/lib/wallet/standard.ts` (or a new `src/lib/wallet/signing.ts`): a function to connect a wallet and get a signer that supports `solana:signAndSendTransaction`.
  - Keep the wallet connected for the session (don't disconnect after sign-in).
  - Expose a hook `useSigningWallet()` for components to access the connected signer.
- **Acceptance Criteria Addressed**: AC-6, AC-7
- **Test Requirements**:
  - `rule` TR-5.1: A wallet without `signAndSendTransaction` is rejected with a clear message.
  - `rule` TR-5.2: A connected signer is returned for a wallet that supports the feature.

## Task 6: Transfer builder + client-side execution
- **Status**: `pending`
- **Priority**: high
- **Depends On**: Task 5
- **Description**:
  - Create `src/lib/wallet/transfer.ts`: build a `SystemProgram.transfer` (native) or `TokenProgram.transferChecked` (SPL) transaction using `@solana/kit`.
  - Create a client helper `executeTransfer(action, signer)` that builds and signs/sends.
  - Wire the chat UI's confirm handler for `transfer` actions to this helper.
- **Acceptance Criteria Addressed**: AC-6, AC-9
- **Test Requirements**:
  - `rule` TR-6.1: Native transfer builder produces a transaction with a `SystemProgram.transfer` instruction and correct amount.
  - `rule` TR-6.2: SPL transfer builder produces a `transferChecked` instruction with correct mint/amount.

## Task 7: Trade (swap) builder + client-side execution
- **Status**: `pending`
- **Priority**: high
- **Depends On**: Task 5
- **Description**:
  - Create `src/lib/wallet/swap.ts`: fetch a Jupiter swap quote (`https://quote-api.jup.ag/v6/quote`) and swap transaction, then sign/send with the wallet.
  - If the quote fails or no wallet is connected, return a clear error (the agent surfaces it).
  - Wire the chat UI's confirm handler for `trade` actions.
- **Acceptance Criteria Addressed**: AC-6, AC-7
- **Test Requirements**:
  - `rule` TR-7.1: With no connected wallet, `executeTrade` throws/returns a "connect a wallet" error.
  - `rule` TR-7.2: A successful quote path calls `signAndSendTransaction` with the swap transaction.

## Task 8: User-facing Send (transfer) button in the UI
- **Status**: `pending`
- **Priority**: medium
- **Depends On**: Task 6
- **Description**:
  - Add a "Send" button on the Wallets page (per wallet) that opens a small form (recipient, amount, token) and a confirmation modal, then executes the same transfer builder.
- **Acceptance Criteria Addressed**: AC-9
- **Test Requirements**:
  - `rule` TR-8.1: The Send button opens a form with recipient and amount fields.
  - `rule` TR-8.2: Confirming invokes the transfer builder.

## Task 9: Update agent create/edit UI for scope
- **Status**: `pending`
- **Priority**: medium
- **Depends On**: Task 1
- **Description**:
  - In the Agents screen, add scope toggles (Manage rules, Manage wallets, Transfers, Trades, Autonomous trading) to the create/edit form.
  - Defaults match `DEFAULT_SCOPE`; autonomous trading is off and visually flagged as risky.
- **Acceptance Criteria Addressed**: AC-2
- **Test Requirements**:
  - `rule` TR-9.1: New agent form defaults have autonomous trading off.
  - `rule` TR-9.2: Saving toggled scope persists and round-trips.

## Task 10: Update docs & env example
- **Status**: `pending`
- **Priority**: medium
- **Depends On**: Tasks 1-9
- **Description**:
  - Update `README.md` to describe agent scope, action confirmation, transfers, and trades.
  - Update `.env.example` to note any new variables (e.g., if a Jupiter referrer key is added).
- **Acceptance Criteria Addressed**: AC-12
- **Test Requirements**:
  - `rule` TR-10.1: README has sections for agent scope and actions.
  - `rule` TR-10.2: `.env.example` mentions Jupiter/referrer if used.

## Task 11: Run pnpm check & create PR
- **Status**: `pending`
- **Priority**: high
- **Depends On**: Tasks 1-10
- **Description**:
  - Run `pnpm check`; fix any lint/type/test/build failures.
  - Commit and push to a new branch; open a pull request against `main`.
- **Acceptance Criteria Addressed**: AC-10, AC-11
- **Test Requirements**:
  - `rule` TR-11.1: `pnpm check` exits 0.
  - `rule` TR-11.2: A PR is opened (or branch pushed with PR-ready commit).
