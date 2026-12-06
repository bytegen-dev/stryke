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

The sidebar, the Settings screen, the CoTrader chat's own controls (Latest message, fast mode) and the model field of the CoTrader form with its picker. **Everything else is still English.** A person who picks Japanese gets a Japanese sidebar and Settings, and English on the other screens. That is a first pass, not a finished translation.

Not translated, and not yet planned: alert and rule texts, the Demo, Perps, Wallets and Trades screens, dialogs and toasts, error messages from the server, the note added to a cut-short CoTrader answer, and page titles and metadata.

## Adding or changing a text

1. Add the key to `messages/en.json`, in the namespace of the screen (`nav`, `settings`, `chat`, `model`, or a new one). Sentence case, plain words, no exclamation marks (`UI-RULES.md` applies to every language).
2. Add the same key to **all six other files**. `pnpm test` fails if any language is missing a key, has an empty text, or changes a `{placeholder}`.
3. Use it: `const t = useTranslations("namespace")` in a client component, `getTranslations` in a server one, then `t("key")` or `t("key", { name })`.
4. Keep the sentence whole. Never build a sentence from translated pieces (word order differs), and never put a number or name into a text by joining strings: use a `{placeholder}`.
5. Keep text that holds a sentence and a link or button ("Show", "Try again") in one message with the link inside, or keep the pair on one line with `whitespace-nowrap`, as `UI-RULES.md` says.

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
