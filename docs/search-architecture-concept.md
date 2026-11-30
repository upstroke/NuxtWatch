# NuxtWatch – Search Architecture

Permanent reference for the rules, structure and extension boundaries of shared search. Implemented today: the title search slice (title, media type, optional single year). Limits and open points are listed at the end.

## Foundations and Working Approach

The starting points are the [TMDb analysis](tmdb-api-analysis.md) and [verified search examples](tmdb-search-examples.md). API capabilities, product decisions, and implemented behavior remain distinct. Title search is the first acceptance case for the shared architecture, not a basis for separate parsers per search path.

Substantiate and implement new search paths individually as vertical slices: verify the API, extend shared criteria and blockers, test the specific flow, and feed findings back into the design. Do not build a complete matrix, rule engine, second routing matrix, storage architecture, or speculative wrappers/files. Reuse shared methods; do not duplicate domain rules across prompts, the matrix, adapters, and interfaces.

## Responsibilities

- LLM: interpret natural language and bound free-text answers and propose criteria changes; proposal validation takes place in the shared LLM module. No state acceptance, endpoint selection, or search execution. LLM `ready` is not authorization to execute.
- Matrix: evaluate concrete paths against the same criteria state for complete coverage and report blockers. No text generation, question binding, or session management.
- Flow: accept validated changes, check whether state is current, determine the next action, bind questions, and reserve execution.
- Adapter: provider parameters, transport, response validation, cards, and totals. No changes to search intent or sessions.
- HTTP/session: external contracts and status mapping; cookie binding, storage, and lifetime, respectively.
- Interfaces: display server-provided questions, options, and results; no second domain-specific search matrix. Candidate resolution is not a result search.

Proposal validation checks the structure, allowed fields, and values of model output. It does not guarantee that a formally permitted change matches the user's actual intent. The application checks executability and state acceptance separately.

## Structure

```text
server/
├── api/search/index.post.ts       # HTTP contracts, runtime, status mapping
├── services/
│   ├── search/
│   │   ├── flow.ts                # Criteria, currency checks, questions, reservations
│   │   ├── matrix.ts              # Capabilities and blockers
│   │   ├── llm.ts                 # Transport, interpretation, proposal validation
│   │   └── texts.ts               # English HTTP and session status messages
│   └── tmdb/
│       ├── title-search.ts        # Title parameters, cards, and totals
│       └── errors.ts              # Error codes, statuses, stable English texts
├── utils/search-session.ts       # Cookie, process-local storage, lifetime
└── utils/locale.ts               # Validated default locale
src/lib/
├── i18n/
│   ├── messages.json             # Application texts for server and browser, all locales
│   ├── locale.ts                 # Supported locales and catalog lookup
│   └── format.ts                 # {name} placeholders, dates, ratings, counts
├── schemas/locale.ts             # Locale validation
├── schemas/search.ts             # Criteria, proposals, questions, actions, responses
├── search-client/actions.ts      # Client logic shared by console and browser: actions, requests, state
└── parser/
    ├── README.md                 # Reasons for each instruction rule
    ├── instructions.ts           # Base and title modules, composition
    └── clarification-instructions.ts
scripts/search.mjs               # Console launcher; registers the module hook
scripts/search-console.mjs       # Guided terminal console (prompts, menus, output)
scripts/search-terminal.mjs      # Console-only helpers: locale, texts, session cookie
scripts/project-modules.mjs      # Lets plain Node load the project's TypeScript modules
scripts/i18n/cli.json            # Terminal client texts, all locales
```

This covers the search area, not the complete project tree. Additional TMDb transport/mapping modules and runtime/provider/card contracts remain separate.

## Model Generation

`server/services/search/llm.ts` sends the composed parser instructions as the system message and the user data (current criteria, user text, clarification context) as the user message. Generation uses temperature 0, a 60 s timeout, at most 256 output tokens and no retries. `NUXT_LLM_REASONING` sets the reasoning effort; empty sends no reasoning option. Local reasoning models need `none`, otherwise they spend the output budget on reasoning and return no proposal.

A Markdown code fence that encloses the whole answer is removed; the rest is parsed as JSON and validated against the proposal schema. Empty, non-JSON or schema-invalid output is a processing failure (502). Structured output (the proposal schema as response format) is not used: it changes model behavior and is adopted only after the parser evaluation shows no regression.

## Criteria and Paths

The shared criteria object describes the user's intent, not the endpoint. Currently supported: title, media type, and an optional single year. Confirmed criteria are preserved unless explicitly changed. The parser instructions state this rule; their modules and the reasons for each rule are described in the [parser README](../src/lib/parser/README.md). Model compliance is measured with the parser evaluation, not assumed.

“Confirmed criteria” means the current criteria state accepted by the application. It implies neither separate user approval of every value nor that the request is already executable.

| Criteria                      | Behavior                                                                          |
| ----------------------------- | --------------------------------------------------------------------------------- |
| Title missing                 | Clarify the title when title search is intended; do not reinterpret other intents |
| Title, `all`, no year         | Multi-search; no optional media-type/year question                                |
| Title, `movie`, optional year | Movie search; year via `primary_release_year`                                     |
| Title, `tv`, optional year    | TV search; year via `first_air_date_year`                                         |
| Title, year, `all`            | Bound choice of `movie` or `tv`; no result search                                 |

An unspecified type and an explicit request for movies and TV both mean `all`, unless a different confirmed type still applies. Explicitly resetting the type to both media is allowed. With a year, `all` is an intermediate state requiring clarification: preserve title/year, select the type, then execute. Do not guess a medium, remove the year, merge lists, or implement custom year post-filtering. This is a product decision, not a fundamental API limitation.

Multiple results alone do not require clarification. Year ranges are not implemented; do not reduce exact dates without being asked. Movie year means primary release year; TV year means first-air year. Discover does not replace free-form title matching. Add further criteria only with their specific API evidence and vertical slice.

### Descriptive Search (planned)

Title search keeps the search endpoints (`/search/multi`, `/search/movie`, `/search/tv`). Discover has no free-text parameter and does not replace them. Descriptive criteria (genre, keyword) use Discover.

| Criteria                                 | Behavior                                                                        |
| ---------------------------------------- | ------------------------------------------------------------------------------- |
| Genre and/or keyword, `movie`, opt. year | Discover Movie; `with_genres`, `with_keywords`, year via `primary_release_year` |
| Genre and/or keyword, `tv`, opt. year    | Discover TV; `with_genres`, `with_keywords`, year via `first_air_date_year`     |
| Genre and/or keyword, `all`              | Bound choice of `movie` or `tv`; no result search                               |
| Title plus genre or keyword              | No single endpoint covers both; reject or clarify                               |

There is no Discover endpoint for both media types. Do not merge movie and TV lists into one ranked list; a later interface may show them as separate sections. Movie and TV genre lists differ (science fiction exists for TV only as the combined "Sci-Fi & Fantasy" genre), so a genre identifier maps to a provider ID per media type. Keyword IDs come from a local keyword catalog through a bounded resolver; see the [keyword concept](keyword-resolution-concept.md). How multiple keyword IDs combine (comma = AND, pipe = OR) is an application decision, not a model decision.

## Actions, State, and Bindings

- `submit`: a new explicit request based on confirmed server-side criteria. It receives a new `requestId` and replaces the previous request before the model call. Existing criteria are initially preserved; previous question and execute bindings are no longer current. If interpretation fails, the previous request is not automatically restored. If no clarification remains necessary, the new request may search directly. No client-side substitute state.
- `clarify`: validate, accept, and reassess a bound answer; never perform a result search. Offered media choices are handled without the LLM; free text uses shared interpretation. The response status `clarified` means the answer was processed. It may include a follow-up question and does not itself authorize execution.
- `execute`: recheck and explicitly execute the current confirmed revision without another LLM interpretation. Required after clarification is complete. An open question or ongoing free-text clarification blocks execution.
- `reset`: remove the previous session association and create a new session context without old criteria.

Validated criteria may already be stored while clarification remains open; an open question does not start a result search. Stored criteria are not automatically executable.

`requestId`, `revision`, and `questionId` bind answers to the request, state, and question. The revision applies within a request and starts at `1` for each new request. It increases when a criteria/clarification result is accepted, not on every HTTP call or execution result. Distinguish separate requests by their request IDs, not by comparing revision numbers.

Late results must not overwrite newer state or reopen old questions. Asynchronous results are checked again for currency before acceptance. External calls do not need to be cancellable for this safeguard. This server-side protection is not comprehensive proof against browser cookie races.

Submit and execute share the reservation before the provider call. An in-progress or successful revision must not be started again; a technical execution failure permits an explicit retry of the same revision. A new submit is a new request and may execute the same criteria again. Neither submit idempotency nor repeated result delivery on repeated execute is guaranteed.

Session storage is process-local: 30 minutes of inactivity, at most 1,000 sessions, neither restart-persistent nor shared across instances. A supplied session cookie whose session no longer exists or has expired produces `410`. Inapplicable question or execute bindings produce `409` when the session is valid and required configuration is available. Because configuration checks sometimes precede binding checks, missing configuration may produce `503` first. Assess access controls and operational limits separately before public operation.

## Cards and Totals

People from multi-search do not become title cards. `include_adult=true`; no adult-based filtering. Locale/pagination are execution options; language is not the provider region. ID and media type jointly identify a card.

The title adapter returns `results` and `totalResults`. Movie/TV use direct provider totals; multi-search subtracts a separate plausible person count using the same search text/adult parameter and the same defaults. An unavailable or implausible count produces `null`; valid cards remain available. Do not fall back to the unfiltered multi-search total. An empty page does not imply a zero total; no backfilling, additional pages, or reordering.

Distinguish technical errors, successful empty lists, and successful result lists.

For result presentation, results belong to the executed request ID and revision. If an interface continues to display previous results during a new, blocked, or failed request, it must identify them as previous results. This is a presentation requirement, not evidence of an already implemented web interface.

Optional result refinement is separate from mandatory clarification before execution and is not fully implemented.

## Texts and Interfaces

`src/lib/i18n/messages.json` provides the application texts in every locale, including the title and media questions and one text per unsupported reason code; the flow takes them from the catalog of the request locale. `searchTexts` keeps the technical HTTP and session status messages, which are English in every locale. Every decision or question that carries a `message` names its `source`: `application` for catalog text, `llm` for a model question. Model text appears only in `needs_clarification`; unsupported requests always show catalog text, and the CLI prints them as a notice with the source. The flow binds the media question as the required `message` field; HTTP validates it and the CLI displays it. The same bound text is used in the free-text context alongside the original request, confirmed criteria, request-specific answers, and current question. Do not maintain general chat history speculatively; do not derive options from model prose.

Client logic that does not depend on the interface lives in `src/lib/search-client/actions.ts`: which actions fit the last validated response, the request each action sends, and the local state after a request. The terminal console uses it now; a browser interface wraps the same functions in a composable that only holds reactive state, so both interfaces follow the same rules. Responses are validated with the authoritative `searchResponseSchema`.

The terminal console (`pnpm search:cli`) is a guided HTTP client built on `@clack/prompts`; its texts are in `scripts/i18n/cli.json`. A menu offers only the actions that fit the last validated server response: a new search, the offered media options and a free-text answer for an open question, "run the confirmed search" only after a `clarified` response with a `ready` decision, reset and exit. A submit is always possible and replaces an open question. Because the server keeps confirmed criteria, the entry reads "change or narrow the search" and shows the current criteria once any restriction exists; only reset starts from the defaults. Media options clarify the question and do not select results. Criteria are shown as one line, model and application messages with their source, binding metadata dimmed, and results as a compact table with title, type, localized date, rating and ID; page counts and total counts are separate.

The console sends exactly one request per chosen action, with the locale, and never follows up automatically. Only a validated response keeps bindings. After 409 or 410, any other failure, an unexpected response or a local cancellation (Ctrl+C during a request), it drops its bindings and reports that the server state is unclear; a local cancellation does not prove that the server stopped processing. A rejected request (400) leaves the state unchanged.

```sh
pnpm search:cli
pnpm search:cli --locale de-DE
node scripts/search.mjs http://localhost:3001 --locale de-DE
```

Nuxt, a model server, and local configuration are required. No provider credentials in the terminal client. TMDb error texts are grouped under three stable English keys in `server/services/tmdb/errors.ts`. Language rules are described under [Language and Locale](#language-and-locale). There is no web interface or wizard yet.

## Language and Locale

The locale selects the language of application texts and of TMDb result data. A request may name it (`locale` on every `POST /api/search` action, later set by a language switcher); otherwise `NUXT_PUBLIC_DEFAULT_LOCALE` (default `en-US`) applies. Locale codes are TMDb `language` values (`en-US`, `de-DE`) and are sent unchanged with every TMDb request of the search, trending and detail routes; trending and detail routes use the default locale. Language is not the provider region.

| Value                                                          | Language                                                                                                                    |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Application texts (`messages.json`, `cli.json`)                | Request locale, else default locale                                                                                         |
| Domain values (`movie`, `tv`, genre identifiers, `questionId`) | Language-independent                                                                                                        |
| TMDb result data (titles, overviews, genre names)              | Locale sent as the TMDb `language` parameter                                                                                |
| TMDb keyword names                                             | English only; TMDb does not translate them                                                                                  |
| `keywordQuery` (internal lookup term)                          | Always English, regardless of locale and input language                                                                     |
| User input                                                     | Any language; interpreted regardless of locale                                                                              |
| Model clarification messages                                   | The user's language; not catalog entries                                                                                    |
| Unsupported requests                                           | The model returns a reason code (`year_range`, `people`, `unsupported_criterion`, `other`); the text comes from the catalog |

The application evaluates and supplies the reason, affected criteria and parameters; the text catalog supplies the wording. Interfaces do not invent domain questions. Options are never extracted from model prose.

There are two message files, each holding all locales: `src/lib/i18n/messages.json` for server and browser texts, `scripts/i18n/cli.json` for the terminal client. The supported locales are the keys of `messages.json`; both files offer the same locales. Each locale has a `languageShortCode` for a language switcher and the same text groups, keys and `{name}` placeholders; `formatMessage` rejects a missing value. Dates, ratings and counts are formatted with `Intl` by the shared functions in `src/lib/i18n/format.ts` (`formatDate`, `formatRating`, `formatCount`, bound to one locale by `createFormatter`); interfaces only display the returned text and contain no fallback logic; calendar dates are numeric with a four-digit year (`05.09.2021`, `09/05/2021`) and formatted in UTC so the day does not shift with the time zone. A missing or invalid date or rating is shown as a dash (`—`) in every locale. A `fallbacks` group in a catalog is only for language-specific texts about missing data, not for texts of another language.

No silent fallback to another language: an unknown request locale is rejected with 400, an invalid default locale is a configuration error (503), and a missing key is caught by the structural test and by type checking. Language negotiation from browser settings, once added, may fall back to the default locale because it is not an explicit choice. The structural test covers keys and placeholders, not translation quality.

## Verification

Time-bound evidence for each slice (checks, live audits, parser evaluations and their limits) is recorded as a log in [`docs/verification/`](verification/). The README links the latest log. Record evidence for later changes as a new log.

## Open Architecture and Security Boundaries

1. The concrete matrix path identifier is not passed through to execution. When extending the system, assess unambiguous propagation of the path decision.
2. The media question remains a generic fallback after handling a missing title or a matching path. New criteria require appropriate clarification or a justified rejection rather than unchecked reuse.
3. General partial acceptance during LLM clarification is not fully implemented. Independent criteria and coupled changes require a separate domain decision.
4. Structured output is not used; the model answer is parsed from free text. Truncated or malformed output fails with 502 without retry. Measure structured output with the parser evaluation before adopting it.
5. Prompt-injection resistance has not been specifically accepted. Schema-valid does not mean faithful to the request; model responses remain untrusted. Agree on deterministic boundary tests and adversarial model tests separately. Security rules are not a passed security audit.

Not fully demonstrated: sustained LLM semantic reliability, instrumented live provider-call counts, guaranteed internal execute overlap, deliberately delayed TMDb responses, controlled real provider/person-count failures, browser cookie races, session expiry/capacity limits, and multi-instance/restart behavior. Controlled service failures/retries do not replace real failure simulations.

This is not evidence of production readiness. Commission further search paths, the web wizard with a language switcher (message catalogs and the request locale exist), optional result refinement, the LLM API key (README TODO), and operational/security work separately. The next agreed path is Discover with genre, followed by keyword resolution on top of that path.
