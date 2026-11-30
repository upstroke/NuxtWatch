/** Interactive bound search client; authoritative state remains on the server. */
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { formatMessage } from '../src/lib/i18n/format.ts';
import cliText from './i18n/cli.json' with { type: 'json' };

// Terminal texts come from the client's own catalog; free model messages are shown unchanged.
const defaultLocale = 'en-US';
const catalogs = cliText.locales;

/**
 * Picks the terminal locale: `--locale`, then `NUXT_PUBLIC_DEFAULT_LOCALE` (with `--env-file=.env`),
 * then English. An unknown explicit value is an error instead of a silent fallback.
 */
function selectLocale(args) {
  const locale = args.locale ?? process.env.NUXT_PUBLIC_DEFAULT_LOCALE ?? defaultLocale;
  if (Object.hasOwn(catalogs, locale)) return locale;
  throw new Error(
    formatMessage(catalogs[defaultLocale].messages.unsupportedLocale, {
      locale,
      locales: Object.keys(catalogs).join(', '),
    }),
  );
}

/** Binds catalog lookups to one locale; `message` fills `{name}` placeholders. */
function createTexts(locale) {
  const catalog = catalogs[locale];
  return {
    locale,
    labels: catalog.labels,
    fallbacks: catalog.fallbacks,
    message: (key, values) => formatMessage(catalog.messages[key], values),
  };
}

const binding = { requestId: z.string().min(1), revision: z.number().int().min(1) };
const questionBinding = { ...binding, questionId: z.string().min(1) };
const questionSchema = z.discriminatedUnion('kind', [
  z.object({
    ...questionBinding,
    kind: z.literal('select_media_type'),
    field: z.literal('mediaType'),
    message: z.string().trim().min(1),
    options: z.array(z.enum(['movie', 'tv'])).min(1),
  }),
  z.object({
    ...questionBinding,
    kind: z.literal('free_text'),
    source: z.enum(['application', 'llm']),
    message: z.string().min(1),
  }),
]);
const criteria = z.record(z.string(), z.unknown());
const decision = z.record(z.string(), z.unknown());
// Validate only fields used by this HTTP client's result presentation.
const resultCardSchema = z.object({
  id: z.number().int().positive(),
  mediaType: z.enum(['movie', 'tv']),
  title: z.string().trim().min(1),
  date: z.iso.date().nullable(),
});
const responseSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('completed'),
    ...binding,
    criteria,
    results: z.array(resultCardSchema),
    totalResults: z.number().int().nonnegative().nullable(),
  }),
  z.object({
    status: z.literal('not_executed'),
    ...binding,
    criteria,
    decision,
    question: questionSchema.optional(),
  }),
  z.object({
    status: z.literal('clarified'),
    ...binding,
    criteria,
    decision,
    question: questionSchema.optional(),
  }),
  z.object({ status: z.literal('reset'), criteria }),
]);

/** Prints the total, the first result page as a table, or the empty-page notice. */
function displayResults(texts, results, totalResults) {
  const { columns, mediaTypes } = texts.labels;
  console.log(
    totalResults === null
      ? texts.message('totalUnavailable')
      : texts.message('totalCount', { count: totalResults.toLocaleString(texts.locale) }),
  );
  if (results.length === 0) {
    console.log(texts.message('noResults'));
    return;
  }
  console.log(texts.message('resultCount', { count: results.length }));
  console.table(
    results.map((result) => ({
      [columns.title]: result.title,
      [columns.mediaType]: mediaTypes[result.mediaType],
      [columns.date]: result.date ?? texts.fallbacks.missingDate,
      [columns.id]: result.id,
    })),
  );
}

/** Runs the interactive loop; the server URL is the first argument, `--locale` is optional. */
async function main() {
  const { values: args, positionals } = parseArgs({
    options: { locale: { type: 'string' } },
    allowPositionals: true,
  });
  const locale = selectLocale(args);
  const texts = createTexts(locale);
  const baseUrl = new URL(positionals[0] ?? 'http://localhost:3000');
  if (!['http:', 'https:'].includes(baseUrl.protocol) || baseUrl.username || baseUrl.password)
    throw new Error(texts.message('invalidServerUrl'));
  const endpoint = new URL('/api/search', baseUrl);
  const terminal = createInterface({ input: stdin, output: stdout });
  let cookie;
  let current;
  terminal.on('SIGINT', () => terminal.close());
  console.log(texts.message('connected', { endpoint: endpoint.href }));
  console.log(texts.message('commands'));
  console.log(texts.message('inputHelp'));
  try {
    while (!terminal.closed) {
      const text = (
        await terminal.question(
          current?.question ? texts.labels.prompts.answer : texts.labels.prompts.search,
        )
      ).trim();
      if (!text) continue;
      if (text === '/exit') break;
      let body;
      if (text === '/reset') body = { action: 'reset', locale };
      else if (text === '/execute') {
        if (
          !current ||
          current.question ||
          current.status !== 'clarified' ||
          current.decision.status !== 'ready'
        ) {
          console.error(texts.message('executionUnavailable'));
          continue;
        }
        body = {
          action: 'execute',
          locale,
          requestId: current.requestId,
          revision: current.revision,
        };
      } else if (text.startsWith('/submit ')) {
        body = { action: 'submit', locale, userText: text.slice(8).trim() };
      } else if (text.startsWith('/select ')) {
        const question = current?.question;
        const index = Number(text.slice(8));
        if (
          !question ||
          question.kind !== 'select_media_type' ||
          !Number.isInteger(index) ||
          index < 1 ||
          index > question.options.length
        ) {
          console.error(texts.message('selectionRequired'));
          continue;
        }
        body = {
          action: 'clarify',
          requestId: question.requestId,
          revision: question.revision,
          questionId: question.questionId,
          answer: { type: 'selection', value: question.options[index - 1] },
        };
      } else if (text.startsWith('/')) {
        console.error(texts.message('unknownCommand'));
        continue;
      } else if (current?.question) {
        const question = current.question;
        body = {
          action: 'clarify',
          requestId: question.requestId,
          revision: question.revision,
          questionId: question.questionId,
          answer: { type: 'text', text },
        };
      } else body = { action: 'submit', locale, userText: text };
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            ...(cookie ? { Cookie: cookie } : {}),
          },
          body: JSON.stringify(body),
          redirect: 'error',
          signal: AbortSignal.timeout(120000),
        });
        for (const value of response.headers.getSetCookie()) {
          const pair = value.split(';', 1)[0];
          if (pair?.startsWith('nuxtwatch-search=')) cookie = pair;
        }
        if (!response.ok) {
          console.error(texts.message('httpFailure', { status: response.status }));
          if ([409, 410].includes(response.status)) {
            current = undefined;
            console.error(texts.message('bindingUnavailable'));
          }
          continue;
        }
        const result = responseSchema.safeParse(await response.json());
        if (!result.success) {
          current = undefined;
          console.error(texts.message('unexpectedResponse'));
          continue;
        }
        current = result.data.status === 'reset' ? undefined : result.data;
        console.log(texts.labels.criteria);
        console.log(JSON.stringify(result.data.criteria, null, 2));
        if (result.data.status === 'reset') console.log(texts.message('reset'));
        else if (result.data.status === 'completed') {
          displayResults(texts, result.data.results, result.data.totalResults);
        } else {
          console.log(texts.labels.notExecuted);
          console.log(JSON.stringify(result.data.decision, null, 2));
          const question = result.data.question;
          if (question?.kind === 'select_media_type') {
            console.log(
              texts.message('question', { source: 'application', message: question.message }),
            );
            question.options.forEach((value, index) =>
              console.log(
                texts.message('selection', {
                  number: index + 1,
                  label: texts.labels.mediaTypes[value],
                }),
              ),
            );
            console.log(texts.message('freeTextHelp'));
          } else if (question)
            console.log(
              texts.message('question', { source: question.source, message: question.message }),
            );
          else if (
            result.data.decision.status === 'unsupported' &&
            typeof result.data.decision.source === 'string' &&
            typeof result.data.decision.message === 'string'
          )
            console.log(
              texts.message('notice', {
                source: result.data.decision.source,
                message: result.data.decision.message,
              }),
            );
          else if (result.data.status === 'clarified' && result.data.decision.status === 'ready')
            console.log(texts.message('executeHelp'));
          console.log(texts.message('noFollowUp'));
        }
      } catch {
        current = undefined;
        console.error(texts.message('requestFailure'));
      }
    }
  } finally {
    terminal.close();
  }
}
main().catch((error) => {
  console.error(
    error instanceof Error ? error.message : catalogs[defaultLocale].messages.startupFailure,
  );
  process.exitCode = 1;
});
