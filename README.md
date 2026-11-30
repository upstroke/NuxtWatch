# NuxtWatch

NuxtWatch helps people find movies and TV shows by describing what they want in their own words. The LLM proposes structured criteria changes; the application validates them, decides whether clarification is required, and executes verified TMDb requests server-side.

The project is also an exploration of working with AI agents: the documentation is written so that an agent can join at any time and continue from the current state. Agents start with [AGENTS.md](AGENTS.md).

## Current status

Version 0.1.0. Implemented: the shared title search through `POST /api/search` and the terminal client. There is no web page yet; the terminal client is the interface for clarifying contracts and flows.

- Criteria: title, media type (`all`, `movie`, `tv`) and an optional single year.
- Title with `all` and no year uses Multi search; explicit movie or TV scope uses the corresponding endpoint.
- Title plus year with `all` requires a movie/TV selection before searching. Title and year are preserved; lists are not merged and the year is not dropped.
- Actions: `submit` (new request, may search immediately), `clarify` (answers a bound question, never searches), `execute` (runs the confirmed state after clarification without another LLM call), `reset` (new session).
- Search cards exclude people. Page results and total counts are separate; an unavailable total is `null`, not zero.
- Parser instructions 3.0.0 are composed from a base module, a title module and a clarification module; each rule is explained in the [parser README](src/lib/parser/README.md).
- Model generation uses temperature 0, a 60 s timeout and 256 output tokens; `NUXT_LLM_REASONING` optionally sets the reasoning effort. A Markdown code fence around the whole answer is removed before parsing.
- Unsupported requests return a reason code (`year_range`, `people`, `unsupported_criterion`, `other`); the application shows the matching catalog text. Every decision or question with a message names its source (`application` or `llm`).
- Texts come from `src/lib/i18n/messages.json` (server and browser) and `scripts/i18n/cli.json` (terminal client), each with `en-US` and `de-DE`. `POST /api/search` accepts an optional `locale`; otherwise `NUXT_PUBLIC_DEFAULT_LOCALE` applies. The locale is sent to TMDb as `language`.
- The terminal console `pnpm search:cli` offers the applicable actions as menus (new search, media options, free-text answer, run the confirmed search, reset, exit).
- The parser evaluation script measures the configured model against synthetic cases (see [Scripts](#scripts)).

The search-foundation task (parser evaluation, instructions, generation settings, reason codes, locale and message catalogs) is complete; the LLM API key is deferred to the [TODO](#todo). Latest verification log: [shared search client and formatting](docs/verification/2026-11-30-shared-search-client.md); all logs are in [docs/verification](docs/verification/).

## Known issues

- `NUXT_LLM_API_KEY` is not read: it is missing from `runtimeConfig.llm`, the runtime schema and the LLM client. Only model servers without authentication work. See [TODO](#todo).
- The model answer is parsed with `JSON.parse` on free text. Output truncated by the 256-token limit or otherwise malformed causes a 502; there is no structured output mode and no retry.
- With reasoning enabled, local reasoning models (for example Gemma 4 in LM Studio) can spend all 256 output tokens on reasoning and return no proposal. Set `NUXT_LLM_REASONING=none` and switch reasoning off in the model server.
- The choice between `unsupported_criterion` and `other` is not stable: a request about a streaming service returned `other`, although the definition assigns it to `unsupported_criterion`.
- TMDb title search is fuzzy: a search for "Dune" also returns French titles containing "d'une". The application does not filter or reorder provider results.
- The parser evaluation does not check the language of model messages.

## Next steps

- Descriptive search with Discover and genre (movie or TV, optional year), as the next path in its own branch. See [descriptive search](docs/search-architecture-concept.md#descriptive-search-planned) in the search concept.
- Keyword resolution experiment, Phase A, on top of the genre path: resolver only, no result search. See the [keyword resolution concept](docs/keyword-resolution-concept.md); all tasks are open.
- Open architecture points: see the end of the [search concept](docs/search-architecture-concept.md).
- Web interface with Nuxt UI: not scheduled yet. Design references from the NextWatch spike are below.

## TODO

Deferred until the project is otherwise complete; local development uses LM Studio without a key.

- **LLM API key (`NUXT_LLM_API_KEY`):** add `apiKey` to `runtimeConfig.llm` (server-only, empty default) and to the runtime schema, and pass it to `createOpenAICompatible`, which sends it as `Authorization: Bearer`. An empty key sends no header. Because the base URL is configurable, a configured key requires:
  - no redirects: the provider gets its own `fetch` with `redirect: 'error'`, as the TMDb client does;
  - `https` for the base URL, except `http` on loopback (`localhost`, `127.0.0.1`, `[::1]`); otherwise the configuration is invalid (503) and the key is never sent.
  - The parser evaluation script reads the key too; `.env.example` and this README are updated.
  - Tests: loopback request with and without key (header present or absent, redirect not followed), schema rules for `https` and loopback, key never in an HTTP error response.

## Getting started

Copy `.env.example` to `.env` and configure TMDb and a local OpenAI-compatible model server (for example LM Studio). Provider credentials stay server-side.

```bash
pnpm install
pnpm dev
pnpm search:cli   # terminal console; needs the running dev server
```

Checks:

```bash
pnpm test
pnpm test:coverage
pnpm lint
pnpm typecheck
```

## Scripts

Package scripts (`pnpm <name>`):

| Script            | Command                                             | Purpose                                                                                                  |
| ----------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `dev`             | `nuxt dev`                                          | Starts the development server with hot reload on port 3000.                                              |
| `build`           | `nuxt build`                                        | Builds the application for production into `.output/`.                                                   |
| `generate`        | `nuxt generate`                                     | Prerenders a static site. Not used yet: the search needs the server routes.                              |
| `preview`         | `nuxt preview`                                      | Serves the production build locally after `build`.                                                       |
| `search:cli`      | `node --env-file-if-exists=.env scripts/search.mjs` | Starts the terminal search console against the running dev server; reads the locale from `.env`.         |
| `postinstall`     | `nuxt prepare`                                      | Runs after `pnpm install` and generates the `.nuxt` types and aliases.                                   |
| `test`            | `vitest run`                                        | Runs unit tests and the isolated HTTP integrations once.                                                 |
| `test:watch`      | `vitest`                                            | Runs Vitest in watch mode while developing.                                                              |
| `test:coverage`   | `vitest run --coverage`                             | Runs Vitest with V8 coverage; the thresholds in `vitest.config.ts` apply.                                |
| `test:e2e`        | `playwright test`                                   | Runs the Playwright HTTP tests in `tests/integration/http` against its own Nuxt dev server on port 3101. |
| `lint`            | `eslint .`                                          | Checks code style and common errors.                                                                     |
| `format`          | `prettier --write .`                                | Formats all files in place.                                                                              |
| `typecheck`       | `nuxt typecheck && pnpm typecheck:tests`            | Type-checks the application, then the tests.                                                             |
| `typecheck:tests` | `vue-tsc -p tests/tsconfig.json --noEmit`           | Type-checks the test files with their own `tsconfig` (Node and Nitro types).                             |

Node tools in `scripts/` (run with `node`, not through `pnpm`):

| Script                        | Purpose                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/search.mjs`          | Guided terminal console for `POST /api/search` with menus and text prompts (UI in `scripts/search-console.mjs`, shared client logic in `src/lib/search-client/actions.ts`). Takes the server URL as argument (default `http://localhost:3000`) and `--locale` (else `NUXT_PUBLIC_DEFAULT_LOCALE`, else `en-US`). Start it with `pnpm search:cli`; the backend must already run. |
| `scripts/parser-eval.mjs`     | Live parser evaluation: sends the synthetic cases in `tests/fixtures/parser-eval-cases.json` to the configured model and reports PASSED, FAILED or BLOCKED. Options `--repeat N`, `--report FILE`, `--cases FILE`. Not part of `pnpm test`.                                                                                                                                     |
| `scripts/project-modules.mjs` | Module hook that lets plain Node load the project's TypeScript modules and `@lib`/`@server` aliases; used by both scripts above.                                                                                                                                                                                                                                                |

```bash
node --env-file=.env scripts/parser-eval.mjs --repeat 3 --report parser-eval-report.json
```

Reports stay local (`parser-eval-report*.json` is ignored); results go into a [verification log](docs/verification/). Details: [Testing](docs/testing.md).

## Documentation

| Document                                                         | Content                                              |
| ---------------------------------------------------------------- | ---------------------------------------------------- |
| [AGENTS.md](AGENTS.md)                                           | Development rules and entry point for agents         |
| [Search concept](docs/search-architecture-concept.md)            | Current search architecture, rules and open points   |
| [Keyword resolution concept](docs/keyword-resolution-concept.md) | Planned experiment for keyword-based preferences     |
| [TMDb API analysis](docs/tmdb-api-analysis.md)                   | Endpoint research and candidate flows                |
| [TMDb search examples](docs/tmdb-search-examples.md)             | Observed requests and responses                      |
| [Home screen](docs/home.md)                                      | Goal for the trending home screen (not implemented)  |
| [Parser README](src/lib/parser/README.md)                        | Parser instruction modules and the reason per rule   |
| [Typing](docs/typing.md), [Testing](docs/testing.md)             | Type and test rules                                  |
| [Verification logs](docs/verification/)                          | Time-bound evidence per completed slice              |
| [Ideas](docs/ideas/)                                             | References from the NextWatch spike, not the roadmap |

## Origin

The repository originated from the NextWatch `v0.0.1` spike source snapshot (`e835d5a7813859ef708c1826963ede62601874a4`), without its original Git history.

The following screenshots are design references from that spike. They do not show the current NuxtWatch implementation.

![Discover design reference](docs/images/discover_dark-desktop.png)
![Details design reference](docs/images/details_dark-deskotp.png)
