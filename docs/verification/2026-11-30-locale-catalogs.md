# Verification log: locale and message catalogs (30 November 2026)

## Scope

- Slice: Locale and message catalogs (task F6): `src/lib/i18n/messages.json` for server and browser texts and `scripts/i18n/cli.json` for the terminal client, each with `en-US` and `de-DE`; optional `locale` on every `POST /api/search` action with `NUXT_PUBLIC_DEFAULT_LOCALE` (default `en-US`) as fallback; the locale is sent unchanged as TMDb `language` on every request. Not a completion log for the search-foundation task.
- Branch and commit: `refactor/search-foundation` at `7f3513b56d59a626f953cf41ce700d60e82cc296`
- Concept: [search concept — language and locale](../search-architecture-concept.md#language-and-locale)

## Checks run by the user

| Check                  | Result                                       | Date and time    |
| ---------------------- | -------------------------------------------- | ---------------- |
| `pnpm test`            | covered by `pnpm test:coverage`              | 30 November 2026 |
| `pnpm lint`            | passed                                       | 30 November 2026 |
| `pnpm typecheck`       | passed                                       | 30 November 2026 |
| `pnpm typecheck:tests` | passed                                       | 30 November 2026 |
| `pnpm test:coverage`   | passed; no test count or percentage supplied | 30 November 2026 |

Reported by the user after the live checks; time and commit of the runs were not stated.

The user started `nuxt dev` and LM Studio for the live checks below.

## Checks run by the agent

On the working tree that was committed unchanged as `7f3513b`, 30 November before the commit:

- `pnpm lint`: exit code 0.
- `pnpm typecheck`: exit code 0, without the Nuxt warning `NUXT_B5003` that the earlier `runtimeConfig.app` placement produced.
- `pnpm test:coverage`: 180 tests passed; 92.58 % statements overall. Includes the catalog structure test for both message files, `formatMessage`, the TMDb client `language` test, the flow locale test and the HTTP contract test `SEARCH-HTTP-008` (request locale, default locale, unsupported locale as `SEARCH-HTTP-001` variant, invalid default as 503).
- `pnpm exec prettier --check .`: all files formatted.

## Live and manual checks

Run by the agent against the user's `nuxt dev` on `localhost:3000` (commit `7f3513b`, clean tree), `.env` with `NUXT_PUBLIC_DEFAULT_LOCALE=en-US`, LM Studio with `google_gemma-4-26b-a4b-it` and reasoning off. 08:42Z (09:42 CET):

| Case                                               | Result                                                                          |
| -------------------------------------------------- | ------------------------------------------------------------------------------- |
| German people request, no `locale`                 | `unsupported`, `people`, English catalog text, `source: application`            |
| Same request, `locale: de-DE`                      | Same decision with the German catalog text                                      |
| German request without a title, `locale: de-DE`    | Model question in German, `source: llm`                                         |
| English request without a title, `locale: en-US`   | Model question in English, `source: llm`                                        |
| German title, `locale: de-DE`                      | Completed; TMDb titles in German                                                |
| Same title, no `locale`                            | Completed; TMDb titles in English                                               |
| Title and year with `all`, `locale: de-DE`         | Media question with the German catalog text                                     |
| `submit` with `locale: fr-FR`                      | 400                                                                             |
| `reset` with `locale: de-DE`                       | 200                                                                             |
| `GET /api/tmdb/trending` and `/api/tmdb/movie/603` | English titles and overviews (before this slice, trending used a fixed `de-DE`) |

Default locale from the environment: the agent started a separate `nuxt dev` on `127.0.0.1:3102` with `NUXT_PUBLIC_DEFAULT_LOCALE=de-DE` and stopped it afterwards; trending and the movie detail returned German titles and overviews. The user's server kept answering during and after this run.

Terminal client: `node --env-file=.env scripts/search.mjs --locale de-DE http://localhost:3000` with title and year, `/select 1` and `/execute`: German prompts, labels, media options and result table; the search completed. Unsupported `--locale fr-FR` ends with an English error listing the available locales (exit code 1).

## Evidence

| Commit    | What it demonstrates                                                                                   |
| --------- | ------------------------------------------------------------------------------------------------------ |
| `bcccd0e` | Previous verification log (unsupported reason codes, catalog texts German only)                        |
| `7f3513b` | Message catalogs, request and default locale, TMDb `language`, terminal client catalog, tests and docs |

## Not verified

- The application's own title question (`clarification.titleRequired`) did not appear live: both requests without a title were answered by a model question. It is covered by unit tests only.
- The live checks used one model and a small number of requests; model message language is not checked automatically.
- Request locale for trending and detail routes does not exist yet; they use the default locale.
- Browser use of `runtimeConfig.public.defaultLocale` and a language switcher (no web interface yet).
- Translation quality of the catalogs; the structural test covers keys and placeholders only.
