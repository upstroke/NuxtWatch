/**
 * Interface-independent control logic for clients of POST /api/search (terminal console now,
 * browser later): which actions fit the last validated response, which request an action sends,
 * and the local state after a request. The server stays authoritative; these guards only decide
 * what is offered and never replace server-side validation. No framework, transport or I/O.
 */
import type { Locale } from '@lib/i18n/locale';
import type { SearchCriteria, SearchRequest, SearchResponse } from '@lib/schemas/search';

type MediaOption = 'movie' | 'tv';

/** Last validated response that carries bindings; reset responses carry none. */
export type ClientState = Exclude<SearchResponse, { status: 'reset' }> | undefined;

export type ClientAction =
  'search' | 'answer' | 'execute' | 'reset' | 'exit' | `select:${MediaOption}`;

/** What happened to one request, as seen by the client. */
export type RequestOutcome =
  | { type: 'response'; data: SearchResponse }
  | { type: 'http'; status: number }
  | { type: 'invalid' }
  | { type: 'failed' }
  | { type: 'cancelled' };

export type OutcomeWarning =
  'requestRejected' | 'bindingUnavailable' | 'stateUnclear' | 'unexpectedResponse' | 'cancelled';

/** True when the server confirmed a clarified, executable revision and asks nothing further. */
export function canExecute(current: ClientState): boolean {
  return (
    current?.status === 'clarified' && !current.question && current.decision.status === 'ready'
  );
}

/**
 * Lists the actions that fit the current server state, most likely first. Media options of a
 * bound selection question come first as `select:<value>`.
 */
export function availableActions(current: ClientState): ClientAction[] {
  const question = current && 'question' in current ? current.question : undefined;
  if (question?.kind === 'select_media_type') {
    return [
      ...question.options.map((value): ClientAction => `select:${value}`),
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
 * Builds the API request for an action; the locale travels with every request.
 *
 * @param input - Text for `search` and `answer`, ignored otherwise.
 * @throws When the action does not fit the current state, so no unbound request is sent.
 */
export function buildRequest(
  action: ClientAction,
  current: ClientState,
  locale: Locale,
  input?: string,
): SearchRequest {
  if (action === 'search' && input) return { action: 'submit', locale, userText: input };
  if (action === 'reset') return { action: 'reset', locale };
  if (action === 'execute' && current && canExecute(current)) {
    return { action: 'execute', locale, requestId: current.requestId, revision: current.revision };
  }
  const question = current && 'question' in current ? current.question : undefined;
  if (question) {
    const binding = {
      action: 'clarify' as const,
      locale,
      requestId: question.requestId,
      revision: question.revision,
      questionId: question.questionId,
    };
    if (action === 'answer' && input) return { ...binding, answer: { type: 'text', text: input } };
    if (question.kind === 'select_media_type') {
      const value = question.options.find((option) => action === `select:${option}`);
      if (value) return { ...binding, answer: { type: 'selection', value } };
    }
  }
  throw new Error(`Action not available: ${action}`);
}

/**
 * Derives the next local state from a request outcome. Only a validated response keeps or
 * replaces bindings; after conflicts, failures or local cancellation the server state is unclear
 * and no bound action is offered until a new search or reset.
 *
 * @returns The new state and a warning, if any.
 */
export function applyOutcome(
  current: ClientState,
  outcome: RequestOutcome,
): { current: ClientState; warning?: OutcomeWarning } {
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
    case 'failed':
      return { current: undefined, warning: 'stateUnclear' };
  }
}

/**
 * True when the last known server criteria restrict anything, so a submit changes or narrows
 * them instead of starting from the defaults (the server keeps confirmed criteria).
 */
export function hasCriteria(criteria: SearchCriteria | undefined): boolean {
  return (
    !!criteria && (!!criteria.title || criteria.year !== undefined || criteria.mediaType !== 'all')
  );
}

/**
 * Formats criteria as one line, for example `Title: Dune · Type: Movie · Year: 2021`.
 *
 * @param labels - Localized field names and media type names of the calling interface.
 */
export function formatCriteria(
  criteria: SearchCriteria,
  labels: {
    title: string;
    mediaType: string;
    year: string;
    mediaTypes: Record<SearchCriteria['mediaType'], string>;
  },
): string {
  const parts = [];
  if (criteria.title) parts.push(`${labels.title}: ${criteria.title}`);
  parts.push(`${labels.mediaType}: ${labels.mediaTypes[criteria.mediaType]}`);
  if (criteria.year !== undefined) parts.push(`${labels.year}: ${criteria.year}`);
  return parts.join(' · ');
}
