/**
 * Control logic of the terminal search client without terminal I/O: locale and texts, response
 * validation, offered actions, API request bodies and local state after a response. The server
 * stays authoritative; local guards only decide which actions are offered.
 */
import { z } from 'zod';
import { formatMessage } from '../src/lib/i18n/format.ts';
import cliText from './i18n/cli.json' with { type: 'json' };

export const defaultLocale = 'en-US';
const catalogs = cliText.locales;

/**
 * Picks the terminal locale: `--locale`, then `NUXT_PUBLIC_DEFAULT_LOCALE`, then English.
 *
 * @throws When the chosen value is not a catalog locale; there is no silent fallback.
 */
export function selectLocale(explicit, environment) {
  const locale = explicit ?? environment ?? defaultLocale;
  if (Object.hasOwn(catalogs, locale)) return locale;
  throw new Error(
    formatMessage(catalogs[defaultLocale].messages.unsupportedLocale, {
      locale,
      locales: Object.keys(catalogs).join(', '),
    }),
  );
}

/** Binds catalog lookups to one locale; `message` fills `{name}` placeholders. */
export function createTexts(locale) {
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
const criteriaSchema = z.object({
  title: z.string().optional(),
  mediaType: z.enum(['all', 'movie', 'tv']),
  year: z.number().int().optional(),
});
const decisionSchema = z.looseObject({
  status: z.string(),
  message: z.string().optional(),
  source: z.enum(['application', 'llm']).optional(),
});
// Validate only fields used by this client's presentation and bindings.
const resultCardSchema = z.object({
  id: z.number().int().positive(),
  mediaType: z.enum(['movie', 'tv']),
  title: z.string().trim().min(1),
  date: z.iso.date().nullable(),
});
export const responseSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('completed'),
    ...binding,
    criteria: criteriaSchema,
    results: z.array(resultCardSchema),
    totalResults: z.number().int().nonnegative().nullable(),
  }),
  z.object({
    status: z.literal('not_executed'),
    ...binding,
    criteria: criteriaSchema,
    decision: decisionSchema,
    question: questionSchema.optional(),
  }),
  z.object({
    status: z.literal('clarified'),
    ...binding,
    criteria: criteriaSchema,
    decision: decisionSchema,
    question: questionSchema.optional(),
  }),
  z.object({ status: z.literal('reset'), criteria: criteriaSchema }),
]);

/** True when the server confirmed a clarified, executable revision and asks nothing further. */
export function canExecute(current) {
  return (
    current?.status === 'clarified' && !current.question && current.decision.status === 'ready'
  );
}

/**
 * Lists the actions offered for the current server state, most likely first. Media options of
 * a bound selection question come first as `select:<value>`.
 */
export function availableActions(current) {
  const question = current?.question;
  if (question?.kind === 'select_media_type') {
    return [
      ...question.options.map((value) => `select:${value}`),
      'answer',
      'search',
      'reset',
      'exit',
    ];
  }
  if (question) return ['answer', 'search', 'reset', 'exit'];
  if (canExecute(current)) return ['execute', 'search', 'reset', 'exit'];
  return ['search', 'reset', 'exit'];
}

/**
 * Builds the API request body for an action; the locale travels with every request.
 *
 * @param {string} [input] - Text for `search` and `answer`, ignored otherwise.
 * @throws When the action does not fit the current state, so no unbound request is sent.
 */
export function buildRequest(action, current, locale, input) {
  const question = current?.question;
  if (action === 'search') return { action: 'submit', locale, userText: input };
  if (action === 'reset') return { action: 'reset', locale };
  if (action === 'execute' && canExecute(current)) {
    return {
      action: 'execute',
      locale,
      requestId: current.requestId,
      revision: current.revision,
    };
  }
  const bound = question && {
    action: 'clarify',
    locale,
    requestId: question.requestId,
    revision: question.revision,
    questionId: question.questionId,
  };
  if (action === 'answer' && bound) return { ...bound, answer: { type: 'text', text: input } };
  if (action.startsWith('select:') && question?.kind === 'select_media_type') {
    const value = action.slice('select:'.length);
    if (question.options.includes(value)) {
      return { ...bound, answer: { type: 'selection', value } };
    }
  }
  throw new Error(`Action not available: ${action}`);
}

/**
 * Derives the next local state from a request outcome. Only a validated response keeps or
 * replaces bindings; after conflicts, failures or local cancellation the server state is unclear
 * and the client offers no bound action until a new search or reset.
 *
 * @param outcome - `{ type: 'response', data }`, `{ type: 'http', status }`, `{ type: 'invalid' }`,
 *   `{ type: 'failed' }` or `{ type: 'cancelled' }`.
 * @returns The new state (`undefined` for none) and the catalog key of a warning, if any.
 */
export function applyOutcome(current, outcome) {
  switch (outcome.type) {
    case 'response':
      return { current: outcome.data.status === 'reset' ? undefined : outcome.data };
    case 'http':
      // A rejected request body is a client error; the server state did not change.
      if (outcome.status === 400) return { current, warning: 'requestRejected' };
      if (outcome.status === 409 || outcome.status === 410) {
        return { current: undefined, warning: 'bindingUnavailable' };
      }
      return { current: undefined, warning: 'stateUnclear' };
    case 'invalid':
      return { current: undefined, warning: 'unexpectedResponse' };
    case 'cancelled':
      return { current: undefined, warning: 'cancelled' };
    default:
      return { current: undefined, warning: 'stateUnclear' };
  }
}

/**
 * True when the last known server criteria restrict anything, so a submit changes or narrows
 * them instead of starting from the defaults (the server keeps confirmed criteria).
 */
export function hasCriteria(criteria) {
  return (
    !!criteria && (!!criteria.title || criteria.year !== undefined || criteria.mediaType !== 'all')
  );
}

/** Formats the server criteria as one line, for example `Title: Dune · Type: Movie · Year: 2021`. */
export function formatCriteria(criteria, texts) {
  const { criteria: labels, mediaTypes } = texts.labels;
  const parts = [];
  if (criteria.title) parts.push(`${labels.title}: ${criteria.title}`);
  parts.push(`${labels.mediaType}: ${mediaTypes[criteria.mediaType]}`);
  if (criteria.year !== undefined) parts.push(`${labels.year}: ${criteria.year}`);
  return parts.join(' · ');
}

/**
 * Keeps only the session cookie from `Set-Cookie` headers; other cookies are ignored.
 *
 * @returns The `name=value` pair, or the previous cookie when none was set.
 */
export function sessionCookie(setCookieHeaders, previous) {
  for (const value of setCookieHeaders) {
    const pair = value.split(';', 1)[0];
    if (pair?.startsWith('nuxtwatch-search=')) return pair;
  }
  return previous;
}
