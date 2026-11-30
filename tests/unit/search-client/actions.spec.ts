/** Tests the shared client logic: offered actions, request bodies and local state after requests. */
import { describe, expect, it } from 'vitest';
import { searchResponseSchema } from '@lib/schemas/search';
import {
  applyOutcome,
  availableActions,
  buildRequest,
  formatCriteria,
  hasCriteria,
} from '@lib/search-client/actions';
import type { ClientAction, ClientState, RequestOutcome } from '@lib/search-client/actions';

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
const criteria = { title: 'Synthetic Film', mediaType: 'all', year: 2021 } as const;

/** Parses a synthetic server response through the authoritative response contract. */
function parsed(value: unknown) {
  return searchResponseSchema.parse(value);
}

/** Narrows a parsed response to a state with bindings. */
function state(value: unknown): ClientState {
  const response = parsed(value);
  if (response.status === 'reset') throw new Error('Expected a response with bindings');
  return response;
}

const withMediaQuestion = state({
  status: 'not_executed',
  ...binding,
  criteria,
  decision: { status: 'needs_clarification', field: 'mediaType', options: ['movie', 'tv'] },
  question: mediaQuestion,
});
const withFreeQuestion = state({
  status: 'not_executed',
  ...binding,
  criteria: { mediaType: 'all' },
  decision: { status: 'needs_clarification', message: 'Which title?', source: 'llm' },
  question: freeQuestion,
});
const executableResponse = parsed({
  status: 'clarified',
  ...binding,
  criteria: { ...criteria, mediaType: 'movie' },
  decision: { status: 'ready', path: 'title', criteria: { ...criteria, mediaType: 'movie' } },
});
const executable = state(executableResponse);
const unsupported = state({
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

describe('Client actions', () => {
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
    { action: 'search', current: undefined },
  ] satisfies { action: ClientAction; current: ClientState }[])(
    'rejects $action without a matching state',
    ({ action, current }) => {
      expect(() => buildRequest(action, current, 'en-US')).toThrow('Action not available');
    },
  );
});

describe('Client state after a request', () => {
  // Statement coverage: a validated response replaces the state; reset clears it.
  it('takes bindings only from validated responses', () => {
    expect(applyOutcome(undefined, { type: 'response', data: executableResponse })).toEqual({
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
  ] satisfies { outcome: RequestOutcome; warning: string }[])(
    'drops bindings after $outcome.type $outcome.status',
    ({ outcome, warning }) => {
      expect(applyOutcome(executable, outcome)).toEqual({ current: undefined, warning });
    },
  );

  // Branch coverage: a rejected request body leaves the server state and the local bindings unchanged.
  it('keeps the state after a 400', () => {
    expect(applyOutcome(withMediaQuestion, { type: 'http', status: 400 })).toEqual({
      current: withMediaQuestion,
      warning: 'requestRejected',
    });
  });
});

describe('Client criteria helpers', () => {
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

  // Statement coverage: criteria are shown as one line with the caller's labels; absent fields are left out.
  it('formats criteria with the given labels', () => {
    const labels = {
      title: 'Titel',
      mediaType: 'Typ',
      year: 'Jahr',
      mediaTypes: { all: 'Film und Serie', movie: 'Film', tv: 'Serie' },
    };
    expect(formatCriteria(criteria, labels)).toBe(
      'Titel: Synthetic Film · Typ: Film und Serie · Jahr: 2021',
    );
    expect(formatCriteria({ mediaType: 'tv' }, labels)).toBe('Typ: Serie');
  });
});
