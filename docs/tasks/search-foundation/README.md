# Task: Search Foundation

Branch `refactor/search-foundation`. Prepares shared search for descriptive criteria without adding a new search path: parser instructions, model generation, locale and unsupported-reason codes. Genre (Discover) and keyword resolution follow in their own branches.

## Decisions

- Title search keeps the search endpoints; Discover is added later for descriptive criteria. With `all`, the application asks for movie or TV; movie and TV lists are not merged.
- Parser instructions are split into a base module and criterion modules (title now; genre and keyword later), composed by the application.
- The title spelling-correction rule is removed; TMDb title search is fuzzy and the rule required catalog knowledge the instructions forbid.
- Real-model evaluation is a scripted live audit with synthetic cases; results go into the verification log, not into `pnpm test`.
- Locale: `NUXT_PUBLIC_DEFAULT_LOCALE` (default `en-US`) is the default locale; a request may name its own locale (later set by a language switcher). Locale codes are TMDb `language` values and are sent unchanged. Application texts use the locale; model clarification messages use the user's language.
- Texts: one message file for server and browser (`src/lib/i18n/messages.json`) and one for the terminal client (`scripts/i18n/cli.json`), each holding all locales with identical keys. No silent fallback to another language: an unknown request locale is rejected, an invalid default locale is a configuration error, missing keys are caught by a structural test. A `fallbacks` group holds display texts for missing data. Technical HTTP status messages stay English and outside the catalog.
- `unsupported` returns a reason code instead of free text. Codes: `year_range`, `people`, `unsupported_criterion`, `other`. The application renders the text from the catalog; `other` shows a generic text.
- `NUXT_LLM_API_KEY` is deferred to the end of the project (README TODO); local development uses LM Studio without a key.

## Tasks

### F1 — Documentation decisions

Search concept (descriptive search, language and locale, next path), keyword concept, API analysis, this task file, `.gitignore` entry for local audit scripts. `docs/ideas/translation-catalog.md` is merged into the search concept and removed by the user (`git rm`).

Acceptance: decisions are in the reference documents; no code changed.

### F2 — Parser evaluation script

`scripts/parser-eval.mjs` with synthetic cases in `tests/fixtures/parser-eval-cases.json`. Calls the configured model through the application's parser path, compares each result with the expected proposal and reports PASSED, FAILED or BLOCKED per case. Cases cover: title only; title and year; explicit movie / TV / both; preserved media type on a new title; correction of one field; year removal; explicit fresh search; ambiguous continuation (clarification); missing title (clarification); year range, people and other unsupported requests; English input; injection-like text inside a title.

Acceptance: baseline results for instructions 1.5.3 are recorded before F3 starts. No credentials, cookies or real conversations are stored.

Guarantee and boundary: semantic behavior of the real model (live audit). Not covered by unit tests.

### F3 — Restructure parser instructions

Split into `base` (trust boundary, input fields, general rules, output contract) and `title` (title, media type and year rules, title examples); the clarification module merges its field descriptions into `base`. Consolidate the media-type rules, remove internal jargon and the stale heading, remove the keyword prohibition from the shared output rules, add examples for `needs_clarification`, `unsupported`, single-field correction, `year: null`, empty changes and English input. Version 2.0.0.

Acceptance: no F2 case regresses against the baseline. A unit test checks module composition and that user data never enters the instructions.

Existing coverage: `tests/unit/services/llm.spec.ts` (proposal parsing with controlled output). Gap: composition.

### F4 — Generation settings

Strip a Markdown code fence that encloses the whole model text before parsing. `temperature: 0`. Explicit timeout (60 s). Optional `NUXT_LLM_REASONING` sent as `reasoning_effort`; unset sends nothing. F4 runs before the F2 baseline: with LM Studio's default, Gemma 4 spends the 256 output tokens on reasoning and returns no proposal.

Structured output (proposal JSON schema as response format) is deferred: the observed failures are covered by reasoning control and fence stripping, constrained decoding would change model behavior before the baseline, and F7 changes the proposal schema. Measure it later with the parser evaluation.

Acceptance: fenced output is accepted; malformed or schema-invalid output remains an error with the existing HTTP mapping. Focused regression tests in `llm.spec.ts`.

### F5 — LLM API key

Deferred until the project is otherwise complete; moved to the [README TODO](../../../README.md#todo) with the agreed design. Not part of this task.

### F6 — Locale and message catalogs

- `NUXT_PUBLIC_DEFAULT_LOCALE` → `runtimeConfig.public.defaultLocale` (default `en-US`), validated against the locales in `messages.json`; invalid → 503 like other missing configuration.
- `src/lib/i18n/messages.json`: `locales` → locale code → `languageShortCode` and text groups (`clarification`, `unsupported`; `fallbacks` when the web interface needs it). Replaces the clarification and unsupported texts in `texts.ts`; `texts.ts` keeps only the English HTTP and session status messages.
- `src/lib/i18n/`: locale list and type derived from the JSON, catalog lookup, `formatMessage` with `{name}` placeholders (a missing value is an error). `localeSchema` in `src/lib/schemas`.
- `POST /api/search`: optional `locale` on every action; absent → default locale. The flow takes the locale for catalog texts.
- TMDb HTTP client takes the language and sends it as `language` on every request (title search incl. count requests, trending, details). The fixed `de-DE` is removed. Trending and detail routes use the default locale until the web interface adds a request locale.
- Terminal client: texts from `scripts/i18n/cli.json` (`en-US`, `de-DE`); locale from `--locale`, else `NUXT_PUBLIC_DEFAULT_LOCALE`, else `en-US`; sends it with every request; still imports no server modules.

Acceptance: structural test for both message files (same keys and placeholders per locale); `formatMessage` rejects missing values; HTTP client test for `language`; flow test that catalog texts follow the locale; HTTP contract test `SEARCH-HTTP-008` for valid, invalid and absent `locale`.

Not in F6: the `@nuxtjs/i18n` module, the language switcher and a request locale for trending and detail routes (web interface).

### F7 — Unsupported reason codes

Proposal schema: `unsupported` carries `reason` (`year_range`, `people`, `unsupported_criterion`, `other`) instead of `message`. Instructions 3.0.0 define the codes; example messages are described (`"..."` plus a Message line) instead of spelled out, because the model copied English example sentences into answers to German input. The flow renders the reason from `searchTexts.unsupported`; every decision and question with a `message` carries `source` (`application` or `llm`). HTTP response schema, terminal client (`Hinweis (application)`) and parser evaluation (reason compared) updated.

Acceptance: no free model text is shown for unsupported requests; a flow test per code; HTTP contract test `SEARCH-HTTP-007`.

### F8 — Completion

Checks from [Testing](../../testing.md), verification log from the [template](../../verification/TEMPLATE.md), README sections "Current status", "Known issues", "Next steps", lasting rules moved into reference documents, this folder deleted.
