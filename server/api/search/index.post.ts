/** Validates HTTP intent and delegates bound flow transitions. */
import { randomUUID } from 'node:crypto';
import { searchRequestSchema, searchResponseSchema } from '@lib/schemas/search';
import { LlmRuntimeConfigSchema } from '@lib/schemas/runtime-config';
import {
  clarifySearch,
  clarifySearchText,
  executeSearch,
  submitForSession,
} from '@server/services/search/flow';
import { searchTexts } from '@server/services/search/texts';
import { createTmdbHttpClient } from '@server/services/tmdb/http';
import { isTmdbError, toTmdbHttpError } from '@server/services/tmdb/errors';
import { getTmdbConfig } from '@server/utils/tmdb';
import { getSearchSession } from '@server/utils/search-session';
import { getDefaultLocale } from '@server/utils/locale';

/** Validates outgoing search data and rejects violations of the public response contract. */
function parseSearchResponse(value: unknown) {
  const response = searchResponseSchema.safeParse(value);
  if (!response.success)
    throw createError({ statusCode: 500, statusMessage: searchTexts.http.invalidResponse });
  return response.data;
}
/** Maps provider failures and other processing errors to sanitized HTTP errors. */
function throwSearchHttpError(error: unknown): never {
  if (isTmdbError(error)) throw createError(toTmdbHttpError(error));
  throw createError({ statusCode: 502, statusMessage: searchTexts.http.processingFailed });
}
/** Converts rejected or superseded execution outcomes to conflicts and validates other outcomes. */
function executionResponse(
  result: Awaited<ReturnType<typeof executeSearch>> | Awaited<ReturnType<typeof submitForSession>>,
) {
  if (result.status === 'rejected')
    throw createError({ statusCode: 409, statusMessage: searchTexts.http.executionNotApplicable });
  if (result.status === 'superseded')
    throw createError({
      statusCode: 409,
      statusMessage: searchTexts.http.requestSuperseded,
    });
  return parseSearchResponse(result);
}
/** Handles session-bound search actions with validated requests and non-cacheable responses. */
export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store');
  const request = searchRequestSchema.safeParse(await readBody(event));
  if (!request.success)
    throw createError({ statusCode: 400, statusMessage: searchTexts.http.invalidRequest });
  const context = getSearchSession(event, request.data.action === 'reset');
  const session = context.session;
  if (request.data.action === 'reset')
    return parseSearchResponse({ status: 'reset', criteria: session.criteria });

  let locale;
  try {
    locale = request.data.locale ?? getDefaultLocale(event);
  } catch {
    throw createError({
      statusCode: 503,
      statusMessage: searchTexts.http.configurationUnavailable,
    });
  }

  /** Validates model configuration only for actions that require language interpretation. */
  const getLlm = () => {
    const config = LlmRuntimeConfigSchema.safeParse(useRuntimeConfig(event).llm);
    if (!config.success)
      throw createError({
        statusCode: 503,
        statusMessage: searchTexts.http.configurationUnavailable,
      });
    return config.data;
  };
  if (request.data.action === 'clarify') {
    const input = request.data;
    const llm = input.answer.type === 'text' ? getLlm() : undefined;
    context.touch();
    let result: Awaited<ReturnType<typeof clarifySearchText>> | ReturnType<typeof clarifySearch>;
    try {
      result = llm
        ? await clarifySearchText(session, input, llm, context.isCurrent, randomUUID, locale)
        : clarifySearch(session, input, context.isCurrent, locale);
    } catch (error) {
      throwSearchHttpError(error);
    }
    if (result.status === 'rejected')
      throw createError({
        statusCode: 409,
        statusMessage: searchTexts.http.clarificationNotApplicable,
      });
    context.touch();
    return parseSearchResponse(result);
  }
  let tmdb;
  try {
    tmdb = getTmdbConfig(event);
  } catch {
    throw createError({
      statusCode: 503,
      statusMessage: searchTexts.http.configurationUnavailable,
    });
  }
  const http = createTmdbHttpClient(
    tmdb,
    (url, options): Promise<unknown> => $fetch<unknown>(url, { ...options, redirect: 'error' }),
    locale,
  );
  if (request.data.action === 'execute') {
    context.touch();
    let result: Awaited<ReturnType<typeof executeSearch>>;
    try {
      result = await executeSearch(session, request.data, http, context.isCurrent, locale);
    } catch (error) {
      throwSearchHttpError(error);
    }
    const response = executionResponse(result);
    context.touch();
    return response;
  }
  const llm = getLlm();
  context.touch();
  let result: Awaited<ReturnType<typeof submitForSession>>;
  try {
    result = await submitForSession(
      session,
      randomUUID(),
      request.data.userText,
      llm,
      http,
      context.isCurrent,
      randomUUID,
      locale,
    );
  } catch (error) {
    throwSearchHttpError(error);
  }
  const response = executionResponse(result);
  context.touch();
  return response;
});
