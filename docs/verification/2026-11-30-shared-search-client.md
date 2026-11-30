# Verification log: shared search client and formatting (30 November 2026)

## Scope

- Slice: Interface-independent client logic moves from the terminal console to `src/lib/search-client/actions.ts` (offered actions, request bodies, local state after a request, criteria line); the console validates responses with `searchResponseSchema`. New shared formatting in `src/lib/i18n/format.ts` (`formatDate`, `formatRating`, `formatCount`, dash for missing values). The console shows a rating column and localized dates. The module hook for plain Node moves to `scripts/project-modules.mjs` and is used by the console and the parser evaluation. Search cards carry no rating when TMDb reports no votes.
- Branch and commit: `refactor/shared-search-client` at `57dc1cf6e456755fe29375916ada43577ed750bd`
- Concept: [search concept — texts and interfaces, language and locale](../search-architecture-concept.md#texts-and-interfaces), [TMDb search examples](../tmdb-search-examples.md)

## Checks run by the user

| Check                | Result | Date and time |
| -------------------- | ------ | ------------- |
| `pnpm test`          | none   |               |
| `pnpm lint`          | none   |               |
| `pnpm typecheck`     | none   |               |
| `pnpm test:coverage` | none   |               |

## Checks run by the agent

On the working trees that were committed unchanged as `744e9e3` and `57dc1cf`, 30 November before each commit:

- `pnpm lint`: exit code 0 (both).
- `pnpm typecheck` (including `typecheck:tests`): exit code 0 (both).
- `pnpm test:coverage`: 217 tests passed; 93.43 % statements overall (both). New or moved: `tests/unit/search-client/actions.spec.ts` (now inside the coverage scope), `tests/unit/i18n/format.spec.ts` (date per locale, same calendar day with `TZ=America/Los_Angeles`, dash for absent, malformed and impossible dates and absent ratings, number grouping), `tests/unit/scripts/search-terminal.spec.ts`; `tests/unit/services/title-search.spec.ts` now expects no rating for zero or unknown votes.
- `pnpm exec prettier --check .`: all files formatted (`744e9e3`).
- Parser evaluation with the moved module hook, one run, on the uncommitted tree before `744e9e3`: 18 PASSED, 0 FAILED, 0 BLOCKED. Parser instructions and `llm.ts` are unchanged; the run shows that the script still loads the application modules.

## Live and manual checks

Run by the agent against the user's `nuxt dev` on `localhost:3000` with LM Studio:

- Console via `pnpm search:cli` in a pseudo-terminal (120 × 50) with scripted key presses, search "Dune", on the tree committed as `744e9e3`: `de-DE` showed dates such as `15.09.2021`, ratings such as `7,8`, total `1.332` and the column "Bewertung"; `en-US` showed `Sep 15, 2021`, `7.8`, `1,332` and "Rating". The unreleased "Dune: Part Three" showed `0,0`, which led to the rating fix.
- HTTP submit "Dune" (`de-DE`) on the tree committed as `57dc1cf`: "Dune: Part Three" returned `rating: null`; rated titles kept their values.
- `node scripts/search.mjs --locale fr-FR`: ends with the unsupported-locale error.

## Evidence

| Commit    | What it demonstrates                                                                          |
| --------- | --------------------------------------------------------------------------------------------- |
| `744e9e3` | Shared client logic and formatting, console split, rating column, module hook, tests and docs |
| `57dc1cf` | No rating without votes in search cards, as documented in the TMDb search examples            |

## Not verified

- The console with the rating fix was not run again after `57dc1cf`; only the HTTP response it reads was checked.
- Appearance in a real terminal window; only pseudo-terminal text output was read.
- Trending and detail mappers were not changed; their handling of ratings without votes is not checked.
- The shared client logic is not yet used by a browser interface.
