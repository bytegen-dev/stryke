# Stryke CoTrader

Next.js app that watches a wallet against its owner's own rules. See `README.md` for what is built and how to run it.

Read `UI-RULES.md` before touching any screen, component or copy, and follow it without being asked:

@UI-RULES.md

Visible text goes through next-intl: read `INTL.md` before adding or changing any text a person sees, and add it to every language file.

## Pushing

Nothing goes straight to `main`: work on a branch, run `pnpm check` (lint, typecheck, tests, build), push the branch and open a pull request. The pre-push hook (`.husky/pre-push`) refuses pushes to `main` and runs `pnpm check`. The pull request template lists what has to be true before it can be merged.
