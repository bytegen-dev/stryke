# UI rules

How screens in this app look and read. They come from Replay (`../dca-checker`) and from corrections made while building this app. Follow them without being asked. When a rule and a request disagree, the request wins for that one case.

## Before building anything

Look at Replay first, every time, for anything that looks or behaves like a dialog, form, card, link row or icon. Do not build it from scratch and compare later.

1. Look for what already exists: `src/components`, `src/components/ui`, and the named classes in `src/app/globals.css`. Reuse it.
2. If it does not exist here, look in Replay (`../dca-checker/src/components`, its `globals.css`) and copy that pattern, markup and classes, rather than inventing one.
3. Only then design something new, and keep it to the tokens below.

## Look

- True black ground (in Dark), mint for action and gains, a cool blue-teal accent. Use the tokens (`bg-background`, `bg-secondary`, `bg-card`, `text-primary`, `text-muted-foreground`, `border-border`, `text-destructive`), never raw hex. Light theme and high contrast come from the same tokens.
- Saira for headings and buttons, in italic on screen titles and cut-corner buttons only; JetBrains Mono for body text, numbers and tables. Sentence case everywhere. No all-caps labels.
- Corners are square (`--radius: 0`). Do not round anything.
- Gains are `text-primary`, losses `text-destructive`.

## Shapes: where the cut corners are, and only there

- A plain box is `border border-border bg-secondary`. Most things are plain boxes.
- Cut corners (top-left and bottom-right, 45 degrees) are used only for: a primary card (`cut-card`), a button (`cut-btn`, with `cut-btn-solid` for the one main action), a dialog (`cut-dialog`), and the joined form below.
- Do not add slants, glows, pulses or shadows to anything else. `shadow-hard` is only where Replay already uses it. If a change would add a new effect, ask first.

## Forms

- Never use the browser's own dropdown (`<select>`). Every dropdown is a custom one in our style: copy Replay's `ui/select.tsx` for a short list, or build on `ui/popover.tsx` for a long one. A list of currencies or countries is `CurrencyPicker` (flag, code, name and a search box); any list of more than a handful of choices gets a search.

- An input with a button beside it is one joined piece with no gap: a wrapper `flex`, the input inside `div.cut-bl` (height `h-11`, `rounded-none border-0 bg-transparent`), then a `Button` with `cut-br cut-primary`. Copy `../dca-checker/src/components/NotifyForm.tsx`.
- Stand-alone fields use `Input` from `components/ui/input` with `rounded-none`, a visible label above, and one clear action.
- The main action is the filled mint button. A secondary action is a quiet underlined text link (for example "Watch without signing"), never a second button. The sign-in page is the one exception: its two ways in are both buttons (filled, then outlined) with "or" between them.

## Cards and hover

- A card that links somewhere is a whole-card link with `tex-hover` (the dotted texture that fades in) and `hover:border-primary/50`. No lift, no travelling light.
- A plain rectangular box can wear corner marks (`corners`): a short mint L at each of its four corners, dim until hovered, then bright; on a box that links somewhere (`corners-move`) they also step a few pixels out from the corners. `corners corners-on` keeps them lit, for a rectangular dialog. `StatTile` and `SplitStatTile` have them. Not for cut-corner shapes.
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
- Signed-out visitors see only the sign-in page: the ways in on the left, a panel in the theme's colour on the right, with a picture for the chosen accent behind it (on a narrow screen the picture is the top half of the page, edge to edge, fading into the ground, with only the panel's title on it) (`.signin-art`, files in `public/signin`; a custom colour borrows one, recoloured to it). The panel's words stand straight on the picture at its foot, in white over a dark shade, with no card. The pictures take turns (`SignInSlides`), and after three rounds of them comes a turn with no panel: the mark beside the title (on a narrow screen, the one at the top) flies out as the big logo over the pentagram, and the picture and the edge's light sink into its ring.
- The line under a screen's title is `PageHeader`'s, which uses `SpotlightText` (the text brightens in a soft circle around the pointer, as in Replay). Do not write that paragraph by hand.
- An intro or walkthrough follows masumi-saas's onboarding: a welcome, then each idea as a diagram that builds itself beside the words (`shell/IntroVisuals.tsx`), with dots, Skip, Back and Next underneath. A dialog is `kit/Modal`, built on Replay's own `ui/dialog`, or Radix with the same structure. The element that draws the cut border (`cut-dialog`) must never have `overflow` set, or the border is clipped and scrollbars appear: whatever scrolls is an inner wrapper with its scrollbar hidden. Adding things happens in a dialog, not in a card that takes up the page.
- Each sidebar link's icon makes a small movement when hovered or focused (the `motion` class on its entry in `AppShell`: `ico-pop`, `ico-ring`, `ico-spin`, `ico-bob`, `ico-plug`, `ico-scan`, or the eye, `eye-idle`). A new link gets one that suits what it is. Things that are not ready sit in the sidebar's collapsible "Coming soon".
- Search is a window (`SearchDialog`), not a page, opened with Cmd+K (Ctrl+K) or the Search button, in the way of the docs' search. A shortcut is shown as one keycap per key (`Kbd`: ⌘ then K), never as one box of text.
- While a screen waits for its data it shows a skeleton shaped like what is coming (`components/skeletons.tsx`, built on `ui/skeleton`, the same as Replay's and masumi-saas's), never the words "Loading…" and never an empty gap. A new screen gets its own skeleton with the same boxes in the same places. `MarkLoader` is for a button that is working. Tooltips use `Hint`. Page content enters with `stagger-in` and nothing else animates on its own; motion that answers a click is fine. Respect reduced motion.
- Layouts must work at phone width: 16px side gutters, no sideways page scroll.
- Anything pinned to the height of the screen (the sidebar, the drawer, a dialog) must scroll when the screen is short, with its scrollbar hidden, and keep its last items reachable. Check it on a short screen, not only a tall one.

- A box's explanation is not a line of text under its header: it is a tooltip behind a small info icon (`Info`) beside the title (`Section`'s `info` prop). The headers of boxes that sit side by side share one height (`headerClassName`).

## Think like the person using it

- This is for traders, not for developers or AI agents. Before adding any card, message or control, ask what the person wants to do right now. If nothing is asked of them, show nothing: a prompt appears only while there is something to do (turn on notifications) and goes away once done.
- Messages about how the server is set up (keys, configuration) are for the operator and do not go on a user's screen. A feature that cannot work for them says so in their words ("Notifications aren't available right now").
- No control may wrap onto two lines or look cramped because of its container: give it room or shorten the label.
- Text that wraps never leaves one word alone on its last line. Paragraphs wrap `pretty` and headings `balance` (set for every `p`, `li`, label and heading in `globals.css`; anything else that holds a sentence gets `text-pretty`). A link or button that ends a sentence ("Show", "Learn more", "Try again") is kept on the line with the word before it: wrap the two in `whitespace-nowrap`.

## Words

- Say what the thing does, in plain words. Name things the way a trader would, not the way the system is built.
- A button says what happens ("Watch", "Connect your wallet and sign", "Sign out"). The same action keeps the same name everywhere.
- No status tags such as "In development" or "Beta", no taglines, no jokes, no exclamation marks, no emoji, no "powered by AI" claims.
- Errors say what went wrong and what to do next, and do not apologise. Empty states say what to do, with the link to do it.
- Do not show a number that means nothing yet (for example credits that are not on sale).

## Before saying a screen is done

- Open it in the browser pane at desktop and phone width, check the console, and look at it. If it cannot be viewed (it needs a sign-in the pane cannot do), say so plainly instead of calling it verified.
- Run `pnpm lint`, `pnpm typecheck` and `pnpm test`.
