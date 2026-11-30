/**
 * Technical HTTP and session status messages, English in every locale. User-facing texts are in
 * `src/lib/i18n/messages.json`; free model messages are not catalog entries.
 */

export const searchTexts = {
  http: {
    invalidResponse: 'Invalid search response',
    processingFailed: 'Search processing failed',
    executionNotApplicable: 'Search execution not applicable',
    requestSuperseded: 'Search request replaced or session expired',
    invalidRequest: 'Invalid search request',
    configurationUnavailable: 'Search configuration unavailable',
    clarificationNotApplicable: 'Clarification no longer applicable',
  },
  session: {
    expired: 'Search session expired; reset required',
    capacityReached: 'Search session capacity reached',
  },
} as const;
