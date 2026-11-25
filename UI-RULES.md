# UI rules

How screens in this app look and read. They come from Replay (`../dca-checker`) and from corrections made while building this app. Follow them without being asked. When a rule and a request disagree, the request wins for that one case.

## Before building anything

Look at Replay first, every time, for anything that looks or behaves like a dialog, form, card, link row or icon. Do not build it from scratch and compare later.

1. Look for what already exists: `src/components`, `src/components/ui`, and the named classes in `src/app/globals.css`. Reuse it.
2. If it does not exist here, look in Replay (`../dca-checker/src/components`, its `globals.css`) and copy that pattern, markup and classes, rather than inventing one.
3. Only then design something new, and keep it to the tokens below.

## Look

- Dark teal-black ground, mint for action and gains, a cool blue-teal accent. Use the tokens (`bg-background`, `bg-secondary`, `bg-card`, `text-primary`, `text-muted-foreground`, `border-border`, `text-destructive`), never raw hex. Light theme and high contrast come from the same tokens.
- Chakra Petch for the wordmark, headings and buttons; JetBrains Mono for body text, numbers and tables. Sentence case everywhere. No all-caps labels.
- Corners are square (`--radius: 0`). Do not round anything.
- Gains are `text-primary`, losses `text-destructive`.

## Shapes: where the cut corners are, and only there

- A plain box is `border border-border bg-secondary`. Most things are plain boxes.
- Cut corners (top-right and bottom-left, 45 degrees) are used only for: a primary card (`cut-card`), a button (`cut-btn`, with `cut-btn-solid` for the one main action), a dialog (`cut-dialog`), and the joined form below.
- Do not add slants, glows, pulses or shadows to anything else. `pulse-ring` is the sign-in card's. `shadow-hard` is only where Replay already uses it. If a change would add a new effect, ask first.

## Forms

- An input with a button beside it is one joined piece with no gap: a wrapper `flex`, the input inside `div.cut-bl` (height `h-11`, `rounded-none border-0 bg-transparent`), then a `Button` with `cut-tr cut-primary`. Copy `../dca-checker/src/components/NotifyForm.tsx`.
- Stand-alone fields use `Input` from `components/ui/input` with `rounded-none`, a visible label above, and one clear action.
- The main action is the filled mint button. A secondary action is a quiet underlined text link (for example "Use a wallet instead", "Watch without signing"), never a second button.

## Cards and hover

- A card that links somewhere is a whole-card link with `tex-hover` (the dotted texture that fades in) and `hover:border-primary/50`. No lift, no travelling light.
- A card for something that is not ready is plain, at `opacity-50`, with "Coming soon". It is not a link.

## Building blocks (use these, do not rebuild them)

- `components/kit/kit.tsx`: `StatTile` (one number that matters), `Section` (a box with a titled header), `EmptyState` (what it is for and what to do), `Pill` and `GainPill` (status and gain, mint or red).
- `components/kit/kit.tsx` also has `Toggle` (an on or off switch) and `SettingRow` (a setting as a line: what it does on the left, the control on the right). Settings live on the Settings screen, in a `Section` of `SettingRow`s.
- Every amount of money goes through `useMoney()` (`components/SettingsProvider`), never `money()` directly, so it follows the chosen currency and the hide-balances setting. A feature that is not ready goes on the Connections screen as a dimmed card.
- `components/kit/WalletAvatar.tsx`: the blocky picture for any wallet or coin address. Use it wherever an address is shown.
- `lib/alertKinds.ts`: the icon, name and colour of each alert kind. `components/PositionRows.tsx`: open positions as rows.
- A number with a unit is one joined box (the number, then its unit with no gap). A setting is a card: icon, name, an On or Off pill, one plain sentence, then the field.
- Big screens with several parts use tabs (underline style) instead of one long stack.

## Screens

- Signed-in screens live in the `(app)` group inside `AppShell` (sidebar on wide screens, top bar and drawer on narrow). A screen starts with `PageHeader`: a title and one line saying what it is for.
- Signed-out visitors see only the sign-in card.
- The line under a screen's title is `PageHeader`'s, which uses `SpotlightText` (the text brightens in a soft circle around the pointer, as in Replay). Do not write that paragraph by hand.
- An intro or walkthrough follows masumi-saas's onboarding: a welcome, then each idea as a diagram that builds itself beside the words (`shell/IntroVisuals.tsx`), with dots, Skip, Back and Next underneath. A dialog is `kit/Modal`, built on Replay's own `ui/dialog`, or Radix with the same structure. The element that draws the cut border (`cut-dialog`) must never have `overflow` set, or the border is clipped and scrollbars appear: whatever scrolls is an inner wrapper with its scrollbar hidden. Adding things happens in a dialog, not in a card that takes up the page.
- Waiting uses `MarkLoader`. Tooltips use `Hint`. Page content enters with `stagger-in` and nothing else animates on its own; motion that answers a click is fine. Respect reduced motion.
- Layouts must work at phone width: 16px side gutters, no sideways page scroll.

## Words

- Say what the thing does, in plain words. Name things the way a trader would, not the way the system is built.
- A button says what happens ("Watch", "Connect your wallet and sign", "Sign out"). The same action keeps the same name everywhere.
- No status tags such as "In development" or "Beta", no taglines, no jokes, no exclamation marks, no emoji, no "powered by AI" claims.
- Errors say what went wrong and what to do next, and do not apologise. Empty states say what to do, with the link to do it.
- Do not show a number that means nothing yet (for example credits that are not on sale).

## Before saying a screen is done

- Open it in the browser pane at desktop and phone width, check the console, and look at it. If it cannot be viewed (it needs a sign-in the pane cannot do), say so plainly instead of calling it verified.
- Run `pnpm lint`, `pnpm typecheck` and `pnpm test`.
