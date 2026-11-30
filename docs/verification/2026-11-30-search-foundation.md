# Verification log: search foundation (30 November 2026)

## Scope

- Slice: Completion of the search-foundation task: parser evaluation script (F2), restructured parser instructions (F3, 2.0.0), generation settings (F4), locale and message catalogs (F6), unsupported reason codes and message sources (F7, instructions 3.0.0), and the completion of the reference documents (F8). The LLM API key (F5) is deferred to the README TODO and not part of this result.
- Branch and commit: `refactor/search-foundation` at `ab7357f7b08391ab1eb543d68549ddd5d51df356` (work tree clean according to the evaluation report)
- Concept: [search concept](../search-architecture-concept.md), [parser README](../../src/lib/parser/README.md), [Testing](../testing.md)

## Checks run by the user

| Check                | Result | Date and time |
| -------------------- | ------ | ------------- |
| `pnpm test`          | none   |               |
| `pnpm lint`          | none   |               |
| `pnpm typecheck`     | none   |               |
| `pnpm test:coverage` | none   |               |

The user's earlier runs of `typecheck`, `typecheck:tests`, `lint` and `test:coverage` on 30 November belong to the locale slice and are not evidence for `ab7357f`.

## Checks run by the agent

On `ab7357f`, 30 November, 10:55 CET:

- `pnpm lint`: exit code 0.
- `pnpm typecheck` (including `typecheck:tests`): exit code 0.
- `pnpm test:coverage`: 180 tests passed; 92.58 % statements overall.

## Live and manual checks

Parser evaluation run by the agent against the user's LM Studio:

```bash
node --env-file=.env scripts/parser-eval.mjs --repeat 3 --report parser-eval-report-f8.json
```

- Time: 09:54:13Z to 09:54:56Z (10:54–10:55 CET); single model calls took 220 to 3256 ms (mean 787 ms).
- Environment: provider `lmstudio`, model `google_gemma-4-26b-a4b-it` (Q4_K_M), temperature 0, 60 s timeout, 256 output tokens, `NUXT_LLM_REASONING=none`; reasoning also off in the LM Studio model settings. Instructions 3.0.0, clarification module 2.0.0.
- Result: 18 PASSED, 0 FAILED, 0 BLOCKED; every case passed in all three runs, the same result as the [3.0.0 evaluation](2026-11-26-unsupported-reason-codes.md).
- Message language (read from the report): the model questions of cases 010 and 011 were German in all runs.

The first attempt on the merge commit `f33aae6` failed before any case ran: since `7f3513b`, `src/lib/i18n/locale.ts` imported `messages.json` without the JSON import attribute that Node requires; Vite and Vitest accepted it. Fixed in `7a0abe5`. A run on the uncommitted fix (18/18) is superseded by the run above.

Live HTTP and terminal checks of the locale slice are recorded in the [locale log](2026-11-30-locale-catalogs.md); they were not repeated for this log.

The report `parser-eval-report-f8.json` stays local and is not committed.

## Evidence

| Commit               | What it demonstrates                                                                          |
| -------------------- | --------------------------------------------------------------------------------------------- |
| `5cf69dd`, `3bc9384` | F1: documentation decisions and task plan                                                     |
| `f84442f`            | F2: parser evaluation script and synthetic cases                                              |
| `3494f70`            | F4: generation settings; [baseline log](2026-11-26-parser-eval-baseline.md) (`b113c0d`)       |
| `356f60e`            | F3: instructions 2.0.0; [log](2026-11-26-parser-instructions-2.0.0.md) (`0a06e01`)            |
| `b7bdb5b`            | F7: reason codes and message sources; [log](2026-11-26-unsupported-reason-codes.md)           |
| `7f3513b`            | F6: locale and message catalogs; [log](2026-11-30-locale-catalogs.md)                         |
| `f1c7000`            | F5 deferred to the README TODO                                                                |
| `7a0abe5`            | JSON import attribute fix found by this evaluation                                            |
| `ab7357f`            | F8: model generation and structured output in the search concept, README, task folder removed |

## Not verified

- F5 (LLM API key) is not implemented; only model servers without authentication work.
- Generalization beyond the 18 evaluation cases; other models, quantizations and reasoning settings.
- Message language is not checked by the evaluation script.
- The choice between `unsupported_criterion` and `other` is not stable (see the reason-code log).
- Structured output was not measured.
- Prompt-injection resistance beyond case 016.
- Browser behavior: there is no web interface yet.
- The link from the baseline log to the deleted task file no longer resolves; the task file is reachable through Git history.
