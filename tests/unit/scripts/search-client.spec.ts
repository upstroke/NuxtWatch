/** Tests the terminal client's control logic: offered actions, request bodies and local state. */
import { describe, expect, it } from 'vitest';
import {
  applyOutcome,
  availableActions,
  buildRequest,
  createTexts,
  formatCriteria,
  hasCriteria,
  responseSchema,
  selectLocale,
  sessionCookie,
} from '../../../scripts/search-client.mjs';

const binding = { requestId: 'request-1', revision: 2 };
const mediaQuestion = {
  ...binding,
  questionId: 'question-1',
  kind: 'select_media_type',
  field: 'mediaType',
  message: 'Movie or TV?',
  options: ['movie', 'tv'],
};
const freeQuestion = {
  ...binding,
  questionId: 'question-2',
  kind: 'free_text',
  source: 'llm',
  message: 'Which title?',
};
const criteria = { title: 'Synthetic Film', mediaType: 'all', year: 2021 };

/** Parses a synthetic server response through the client's own response schema. */
function parsed(value: unknown) {
  return responseSchema.parse(value);
}

const withMediaQuestion = parsed({
  status: 'not_executed',
  ...binding,
  criteria,
  decision: { status: 'needs_clarification', field: 'mediaType', options: ['movie', 'tv'] },
  question: mediaQuestion,
});
const withFreeQuestion = parsed({
  status: 'not_executed',
  ...binding,
  criteria: { mediaType: 'all' },
  decision: { status: 'needs_clarification', message: 'Which title?', source: 'llm' },
  question: freeQuestion,
});
const executable = parsed({
  status: 'clarified',
  ...binding,
  criteria: { ...criteria, mediaType: 'movie' },
  decision: { status: 'ready', path: 'title', criteria: { ...criteria, mediaType: 'movie' } },
});
const unsupported = parsed({
  status: 'not_executed',
  ...binding,
  criteria: { mediaType: 'all' },
  decision: {
    status: 'unsupported',
    reason: 'people',
    message: 'No people.',
    source: 'application',
  },
});

describe('Terminal client actions', () => {
  // Branch coverage: offered actions follow the server state; execution only after a ready clarification.
  it.each([
    { label: 'no state', current: undefined, actions: ['search', 'reset', 'exit'] },
    {
      label: 'media question',
      current: withMediaQuestion,
      actions: ['select:movie', 'select:tv', 'answer', 'search', 'reset', 'exit'],
    },
    {
      label: 'free-text question',
      current: withFreeQuestion,
      actions: ['answer', 'search', 'reset', 'exit'],
    },
    {
      label: 'ready clarification',
      current: executable,
      actions: ['execute', 'search', 'reset', 'exit'],
    },
    { label: 'unsupported request', current: unsupported, actions: ['search', 'reset', 'exit'] },
  ])('offers the actions for $label', ({ current, actions }) => {
    expect(availableActions(current)).toEqual(actions);
  });

  // Statement coverage: each action maps to the existing API action with bindings and locale.
  it('builds bound API requests with the locale', () => {
    expect(buildRequest('search', withMediaQuestion, 'de-DE', 'Dune')).toEqual({
      action: 'submit',
      locale: 'de-DE',
      userText: 'Dune',
    });
    expect(buildRequest('select:tv', withMediaQuestion, 'de-DE')).toEqual({
      action: 'clarify',
      locale: 'de-DE',
      requestId: 'request-1',
      revision: 2,
      questionId: 'question-1',
      answer: { type: 'selection', value: 'tv' },
    });
    expect(buildRequest('answer', withFreeQuestion, 'en-US', 'Dune')).toMatchObject({
      action: 'clarify',
      questionId: 'question-2',
      answer: { type: 'text', text: 'Dune' },
    });
    expect(buildRequest('execute', executable, 'en-US')).toEqual({
      action: 'execute',
      locale: 'en-US',
      requestId: 'request-1',
      revision: 2,
    });
    expect(buildRequest('reset', undefined, 'en-US')).toEqual({ action: 'reset', locale: 'en-US' });
  });

  // Branch coverage: actions that do not fit the state never produce an unbound request.
  it.each([
    { action: 'execute', current: withMediaQuestion },
    { action: 'execute', current: unsupported },
    { action: 'answer', current: undefined },
    { action: 'select:movie', current: withFreeQuestion },
    { action: 'select:all', current: withMediaQuestion },
  ])('rejects $action without a matching state', ({ action, current }) => {
    expect(() => buildRequest(action, current, 'en-US')).toThrow('Action not available');
  });
});

describe('Terminal client state after a request', () => {
  // Statement coverage: a validated response replaces the state; reset clears it.
  it('takes bindings only from validated responses', () => {
    expect(applyOutcome(undefined, { type: 'response', data: executable })).toEqual({
      current: executable,
    });
    expect(
      applyOutcome(executable, {
        type: 'response',
        data: parsed({ status: 'reset', criteria: { mediaType: 'all' } }),
      }),
    ).toEqual({ current: undefined });
  });

  // Branch coverage: conflicts, failures and local cancellation drop bindings without a retry.
  it.each([
    { outcome: { type: 'http', status: 409 }, warning: 'bindingUnavailable' },
    { outcome: { type: 'http', status: 410 }, warning: 'bindingUnavailable' },
    { outcome: { type: 'http', status: 502 }, warning: 'stateUnclear' },
    { outcome: { type: 'invalid' }, warning: 'unexpectedResponse' },
    { outcome: { type: 'failed' }, warning: 'stateUnclear' },
    { outcome: { type: 'cancelled' }, warning: 'cancelled' },
  ])('drops bindings after $outcome.type $outcome.status', ({ outcome, warning }) => {
    expect(applyOutcome(executable, outcome)).toEqual({ current: undefined, warning });
  });

  // Branch coverage: a rejected request body leaves the server state and the local bindings unchanged.
  it('keeps the state after a 400', () => {
    expect(applyOutcome(withMediaQuestion, { type: 'http', status: 400 })).toEqual({
      current: withMediaQuestion,
      warning: 'requestRejected',
    });
  });
});

describe('Terminal client helpers', () => {
  // Branch coverage: explicit locale wins, then the environment, then English; unknown values fail.
  it('selects the locale without silent fallback', () => {
    expect(selectLocale('de-DE', 'en-US')).toBe('de-DE');
    expect(selectLocale(undefined, 'de-DE')).toBe('de-DE');
    expect(selectLocale(undefined, undefined)).toBe('en-US');
    expect(() => selectLocale('fr-FR', undefined)).toThrow('Unsupported locale: fr-FR');
  });

  // Statement coverage: criteria are shown as one localized line; absent fields are left out.
  it('formats criteria in the client locale', () => {
    expect(formatCriteria(criteria, createTexts('de-DE'))).toBe(
      'Titel: Synthetic Film · Typ: Film und Serie · Jahr: 2021',
    );
    expect(formatCriteria({ mediaType: 'tv' }, createTexts('en-US'))).toBe('Type: TV show');
  });

  // Branch coverage: any restriction kept by the server turns the next submit into a refinement.
  it.each([
    { criteria: undefined, refine: false },
    { criteria: { mediaType: 'all' }, refine: false },
    { criteria: { title: 'Dune', mediaType: 'all' }, refine: true },
    { criteria: { mediaType: 'movie' }, refine: true },
    { criteria: { mediaType: 'all', year: 2021 }, refine: true },
  ] as const)('treats $criteria as refinement: $refine', ({ criteria, refine }) => {
    expect(hasCriteria(criteria)).toBe(refine);
  });

  // Branch coverage: only the search session cookie is kept.
  it('keeps only the session cookie', () => {
    expect(
      sessionCookie(
        ['other=1; Path=/', 'nuxtwatch-search=abc; Path=/api/search; HttpOnly'],
        undefined,
      ),
    ).toBe('nuxtwatch-search=abc');
    expect(sessionCookie(['other=1'], 'nuxtwatch-search=old')).toBe('nuxtwatch-search=old');
  });
});
