# Languages (next-intl)

How the app is translated, how to add a text or a language, and what is and is not done. Read it before touching any visible text.

## How it works

- The app is offered in seven languages: English (the default), Chinese, German, French, Spanish, Japanese and Korean. The list is `src/i18n/locales.ts`; each language is named in its own words so a person can find theirs whatever the app is set to.
- The language is **not** in the address. A page keeps its address in every language. The person's choice is kept in the `stryke-locale` cookie (a year). With no cookie, the browser's `Accept-Language` decides, and with nothing the app has, English.
- `src/i18n/request.ts` loads `messages/en.json` and lays the chosen language over it. **A text that is not translated yet shows in English**, never as a raw key.
- `src/app/layout.tsx` sets `<html lang>` and wraps the app in `NextIntlClientProvider`.
- The picker is `components/LanguagePicker.tsx`, on the Settings screen. It is a custom popover, never the browser's own dropdown (see `UI-RULES.md`). Choosing a language writes the cookie and calls `router.refresh()`, so the page is drawn again on the server in that language with everything on it as it was.
- The CoTrader answers in the chosen language by default. The chat route reads the same cookie (`localeOfRequest`) and `systemPrompt` tells the model which language to use, also for a message too short to tell (a ticker) and whatever language earlier messages were in. When the person's latest message is clearly in another language, it answers in that one. Tickers, market names, numbers and tool names stay as they are. English adds nothing to the prompt.

## What is translated

Every screen of the app, its dialogs, forms, empty states, tooltips and screen-reader labels: sign-in, Overview, Agents and the CoTrader chat, Wallets and rules, Trades, Perps, Demo, Alerts, Call scorecard, Connections, Account, Settings, the token page, the search window (with its built-in entries, `searchIndex`), the intro, notifications, and the shared pieces (currency picker, toasts, the update prompt, skeleton labels).

Still English, because the text is made on the server or in `src/lib` rather than drawn through a component:

- Alert titles and bodies, and what a rule said when it fired (stored as text when the alert is made).
- Error messages sent by the API, and a few fallbacks used when the server sends none (`getJson` in `TokenPanel`, `solBalance` in `TransferDialog`, `PrivySigner`, `paperError`).
- The confirmations built in `lib` (`perpDoneMessage`, `tradeDoneMessage`) and the question sent to the CoTrader by "Analyse" (`analysisAsk`).
- The share-card image, currency names in the currency picker, the note added to a cut-short CoTrader answer, and page titles and metadata.
- The Admin screen, which only the operator sees.
- Search keywords: the English keywords of a built-in search entry still match in every language, beside its translated title and line.

Names are not translated: Stryke, CoTrader, Replay, Hyperliquid, Solana, wallet and model names, tickers.

## Adding or changing a text

1. Add the key to `messages/en.json`, in the namespace of the screen (`nav`, `settings`, `chat`, `perps`, `demo`, `token`, or a new one; words used everywhere, such as Save and Cancel, are in `common`). Sentence case, plain words, no exclamation marks (`UI-RULES.md` applies to every language).
2. Add the same key to **all six other files**. `pnpm test` fails if any language is missing a key, has an empty text, or changes a `{placeholder}`.
3. Use it: `const t = useTranslations("namespace")` in a client component, `getTranslations` in a server one, then `t("key")` or `t("key", { name })`.
4. Keep the sentence whole. Never build a sentence from translated pieces (word order differs), and never put a number or name into a text by joining strings: use a `{placeholder}`.
5. Keep text that holds a sentence and a link or button ("Show", "Try again") in one message with the link inside, or keep the pair on one line with `whitespace-nowrap`, as `UI-RULES.md` says.

6. A count uses an ICU plural in English, German, French and Spanish (`{count, plural, one {# wallet} other {# wallets}}`) and a plain `{count}` in Japanese, Korean and Chinese. Every branch must hold more than one bare word in braces: write `one {# person}`, never `one {person}`, or the test reads the word as a placeholder.
7. One translator per namespace, named so nothing is shadowed: `t` for the screen's own namespace, `cm` (or `c`) for `common`, and a short name for a borrowed one (`tc` chat, `ta` agents, `pp` perps, `td` demo, `tk` token). Where `t` is already a loop variable, rename one of them.
8. A translator used inside `useEffect`, `useCallback` or `useMemo` goes in its list of dependencies.
9. "5 minutes ago" and "for 2 hours" come from `useAgo()` (`components/useAgo.ts`): `ago(seconds, now)` and `ago.span(from, to)`.
10. A text chosen by a value (a tone, an alert kind, a search entry) is looked up by that value: `t(`tone.${tone}`)`. Keep every such key in every language file.

Money goes through `useMoney()` as always; dates and numbers that are not money should use `useFormatter()` from next-intl, not a fixed `en-US` format, so they follow the language.

## Adding a language

1. Add it to `LOCALES` in `src/i18n/locales.ts` with its code, its own name and its English name (`english`, used to tell the CoTrader which language to answer in).
2. Copy `messages/en.json` to `messages/<code>.json` and translate every text.
3. `pnpm test`. That is all: the picker, the browser match and the fallback follow from the list.

## Known limits

- **The translations were not written by native speakers.** The Chinese, Japanese and Korean above all need a read by someone fluent before the languages are advertised. Pay attention to the tone: short and plain, as the English is.
- **Every page is drawn per request.** Reading the cookie in the root layout means no page of the app is static. The app is almost all dynamic already, so this costs little, but it is the price of keeping addresses free of a language.
- **Text that is long in one language** (German above all) can wrap or crowd a control. `UI-RULES.md` says no control may wrap onto two lines: check each translated screen in German at phone width.
- **Right to left** (Arabic, Hebrew) is not supported: the layout assumes left to right. Adding one needs a pass over the whole app.
- The server's own English (errors from the API, the CoTrader's cut-short note) is not translated, since it is not drawn through a page.

## Before saying a language change is done

- `pnpm test` (the language files agree), `pnpm lint`, `pnpm typecheck`.
- Open the screen in the browser pane in a long language (German) and a wide-character one (Japanese), at desktop and phone width, and look for wrapped controls and clipped text.
- Check the CoTrader answers in the chosen language.
