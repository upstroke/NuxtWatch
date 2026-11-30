# Verification log: guided terminal console (30 November 2026)

## Scope

- Slice: The terminal client `scripts/search.mjs` becomes a guided console with `@clack/prompts` menus and text prompts instead of slash commands; control logic in `scripts/search-client.mjs`; new texts in `scripts/i18n/cli.json`; launch command `pnpm search:cli`. Backend, API, parser instructions and matrix are unchanged.
- Branch and commit: `feature/cli-workbench` at `d4f5468063f0ad372130d9aab1fd09cbc5e27d7d`
- Concept: [search concept — texts and interfaces](../search-architecture-concept.md#texts-and-interfaces)

## Checks run by the user

| Check                | Result | Date and time |
| -------------------- | ------ | ------------- |
| `pnpm test`          | none   |               |
| `pnpm lint`          | none   |               |
| `pnpm typecheck`     | none   |               |
| `pnpm test:coverage` | none   |               |

## Checks run by the agent

On the working tree that was committed unchanged as `d4f5468`, 30 November before the commit:

- `pnpm lint`: exit code 0.
- `pnpm typecheck` (including `typecheck:tests`): exit code 0.
- `pnpm test:coverage`: 202 tests passed; 92.58 % statements overall (the console scripts are outside the coverage scope `src/lib/**` and `server/**`). New: `tests/unit/scripts/search-client.spec.ts` with offered actions per state, request bodies with bindings and locale, rejection of actions without a matching state, local state after responses, conflicts, failures and cancellation, locale selection, criteria formatting and session cookie handling.
- `pnpm exec prettier --check .`: all files formatted.
- `pnpm search:cli --locale fr-FR`: ends with the unsupported-locale error; with `pnpm search:cli -- --locale fr-FR` pnpm forwards the separator, so the documentation uses the form without `--`.

## Live and manual checks

Run by the agent against the user's `nuxt dev` on `localhost:3000` with LM Studio (`google_gemma-4-26b-a4b-it`, reasoning off). The console ran in a pseudo-terminal (120 × 50) driven by scripted key presses; the output was read as text.

| Locale  | Sequence                                                                  | Result                                                                                                                                                        |
| ------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `de-DE` | New search "Dune 2021" → media menu "Film" → "Bestätigte Suche ausführen" | German banner text, menus and labels; media question from the application; execution offered only after the clarified ready response; 20 results and total 64 |
| `en-US` | New search with a people request                                          | `NOTICE (application)` with the catalog text; no question; menu without execution                                                                             |
| `en-US` | New search without a title → "Answer in free text" → "Dune" → reset       | `QUESTION (llm)`; after the answer the criteria are confirmed and execution is offered; reset starts a new context                                            |
| `en-US` | New search "Dune", Ctrl+C during the request → exit                       | Request cancelled locally, warning that the server may still have processed it, bindings dropped; the console kept running and exited from the menu           |

During development, Ctrl+C during a request ended the whole process because Clack's spinner calls `process.exit` on Ctrl+C; it was replaced by an own progress line before the commit. That run is not evidence for `d4f5468`.

## Evidence

| Commit    | What it demonstrates                                                              |
| --------- | --------------------------------------------------------------------------------- |
| `d4f5468` | Guided console, control module and tests, `search:cli`, texts, README and concept |

## Not verified

- Appearance in a real terminal window (colors, widths, fonts); only pseudo-terminal text output was read.
- Ctrl+C inside a text prompt and at the action menu, and terminals narrower than the banner.
- Windows terminals.
- Behavior when the server answers 409 or 410 during a live session (covered by unit tests of the control logic only).
- The local cancellation does not show whether the server finished the cancelled request.
