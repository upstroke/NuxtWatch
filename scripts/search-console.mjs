/**
 * Guided terminal console for POST /api/search: menus and text prompts instead of slash commands.
 * Started through `search.mjs`. Control logic and formatting come from the shared `@lib` modules
 * that a browser interface uses as well; the server stays authoritative for criteria, bindings
 * and execution. No server modules, credentials or automatic follow-up calls.
 */
import { styleText, parseArgs } from 'node:util';
import { intro, isCancel, log, outro, select, text } from '@clack/prompts';
import { formatCount, formatDate, formatRating } from '@lib/i18n/format';
import { searchResponseSchema } from '@lib/schemas/search';
import {
  applyOutcome,
  availableActions,
  buildRequest,
  formatCriteria,
  hasCriteria,
} from '@lib/search-client/actions';
import { createTexts, defaultLocale, selectLocale, sessionCookie } from './search-terminal.mjs';

const requestTimeoutMs = 120000;

// Figlet "standard" glyphs at full width; "Nuxt" and "Watch" are printed in two tones.
const glyphs = {
  N: [' _   _ ', '| \\ | |', '|  \\| |', '| |\\  |', '|_| \\_|'],
  u: ['       ', ' _   _ ', '| | | |', '| |_| |', ' \\__,_|'],
  x: ['      ', '__  __', '\\ \\/ /', ' >  < ', '/_/\\_\\'],
  t: [' _   ', '| |_ ', '| __|', '| |_ ', ' \\__|'],
  W: ['__        __', '\\ \\      / /', ' \\ \\ /\\ / / ', '  \\ V  V /  ', '   \\_/\\_/   '],
  a: ['       ', '  __ _ ', ' / _` |', '| (_| |', ' \\__,_|'],
  c: ['      ', '  ___ ', ' / __|', '| (__ ', ' \\___|'],
  h: [' _     ', '| |__  ', "| '_ \\ ", '| | | |', '|_| |_|'],
};

/** Joins glyphs of a word line by line. */
function bannerLines(word) {
  return glyphs.N.map((_line, row) => [...word].map((letter) => glyphs[letter][row]).join(''));
}

/** Prints the two-tone banner when the terminal is wide enough; otherwise nothing. */
function printBanner() {
  const nuxt = bannerLines('Nuxt');
  const watch = bannerLines('Watch');
  const width = (nuxt[0]?.length ?? 0) + (watch[0]?.length ?? 0);
  if (!process.stdout.isTTY || (process.stdout.columns ?? 0) < width) return;
  nuxt.forEach((line, row) => console.log(styleText('cyan', line) + styleText('bold', watch[row])));
}

/** Collects the console's localized labels for the shared criteria formatter. */
function criteriaLabels(texts) {
  return { ...texts.labels.criteria, mediaTypes: texts.labels.mediaTypes };
}

/** Prefixes a message with its colored, always visible text label. */
function tagged(texts, kind, color, message) {
  return `${styleText(color, texts.labels.tags[kind])}  ${message}`;
}

/**
 * Builds the menu entries for the currently offered actions. With known criteria the submit
 * entry reads "change or narrow" and shows them, because the server keeps them.
 */
function menuOptions(texts, current, criteria) {
  const { actions, hints, mediaTypes } = texts.labels;
  const refine = hasCriteria(criteria);
  return availableActions(current).map((action) => {
    if (action.startsWith('select:')) {
      return { value: action, label: mediaTypes[action.slice('select:'.length)] };
    }
    if (action === 'search') {
      const hint = current?.question
        ? hints.searchInstead
        : refine
          ? texts.message('currentCriteria', {
              criteria: formatCriteria(criteria, criteriaLabels(texts)),
            })
          : undefined;
      return {
        value: action,
        label: refine ? actions.refine : actions.search,
        ...(hint ? { hint } : {}),
      };
    }
    const hint = { answer: hints.answer, execute: hints.execute, reset: hints.reset }[action];
    return { value: action, label: actions[action], ...(hint ? { hint } : {}) };
  });
}

/** Asks for non-empty text; returns `undefined` when the user cancels. */
async function askText(texts, message, placeholder) {
  const value = await text({
    message,
    ...(placeholder ? { placeholder } : {}),
    validate: (input) => (input?.trim() ? undefined : texts.message('emptyInput')),
  });
  return isCancel(value) ? undefined : value.trim();
}

/**
 * Shows a progress line while a request runs. Clack's spinner exits the process on Ctrl+C, so
 * this one listens for SIGINT itself and only reports it through `onInterrupt`.
 */
function startProgress(message, onInterrupt) {
  const frames = ['◒', '◐', '◓', '◑'];
  const interactive = process.stdout.isTTY;
  let frame = 0;
  const draw = () =>
    process.stdout.write(
      `\r\x1b[2K${styleText('magenta', frames[frame++ % frames.length])}  ${message}`,
    );
  if (interactive) draw();
  const timer = interactive ? setInterval(draw, 100) : undefined;
  process.once('SIGINT', onInterrupt);
  /** Replaces the progress line with a final status line. */
  const finish = (symbol, text) => {
    clearInterval(timer);
    process.removeListener('SIGINT', onInterrupt);
    process.stdout.write(`${interactive ? '\r\x1b[2K' : ''}${symbol}  ${text}\n`);
  };
  return {
    stop: (text) => finish(styleText('green', '◇'), text),
    error: (text) => finish(styleText('red', '■'), text),
  };
}

/**
 * Sends one request with a progress line. Ctrl+C during the request aborts it locally only; the
 * outcome then says `cancelled` because the server may already have processed it.
 */
async function send(texts, endpoint, session, body) {
  const controller = new AbortController();
  const progress = startProgress(texts.message('sending'), () => controller.abort());
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(session.cookie ? { Cookie: session.cookie } : {}),
      },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(requestTimeoutMs)]),
    });
    session.cookie = sessionCookie(response.headers.getSetCookie(), session.cookie);
    if (!response.ok) {
      progress.error(texts.message('httpFailure', { status: response.status }));
      return { type: 'http', status: response.status };
    }
    const parsed = searchResponseSchema.safeParse(await response.json());
    if (!parsed.success) {
      progress.error(texts.message('requestFailed'));
      return { type: 'invalid' };
    }
    progress.stop(texts.message('received'));
    return { type: 'response', data: parsed.data };
  } catch {
    if (controller.signal.aborted) {
      progress.error(texts.message('requestCancelled'));
      return { type: 'cancelled' };
    }
    progress.error(texts.message('requestFailed'));
    return { type: 'failed' };
  }
}

/** Prints the first result page as a compact table with total and page counts. */
function showResults(texts, data) {
  const { columns, mediaTypes } = texts.labels;
  log.success(
    tagged(
      texts,
      'success',
      'green',
      data.results.length === 0
        ? texts.message('noResults')
        : texts.message('resultCount', { count: data.results.length }),
    ),
  );
  log.info(
    data.totalResults === null
      ? texts.message('totalUnavailable')
      : texts.message('totalCount', { count: formatCount(data.totalResults, texts.locale) }),
  );
  if (data.results.length === 0) return;
  console.table(
    data.results.map((result) => ({
      [columns.title]: result.title,
      [columns.mediaType]: mediaTypes[result.mediaType],
      [columns.date]: formatDate(result.date, texts.locale),
      [columns.rating]: formatRating(result.rating, texts.locale),
      [columns.id]: result.id,
    })),
  );
}

/** Prints criteria, server feedback, the open question and dimmed binding metadata. */
function showResponse(texts, data) {
  if (data.status === 'reset') {
    log.success(tagged(texts, 'success', 'green', texts.message('reset')));
    return;
  }
  log.info(
    tagged(
      texts,
      'info',
      'cyan',
      texts.message('criteria', { criteria: formatCriteria(data.criteria, criteriaLabels(texts)) }),
    ),
  );
  if (data.status === 'completed') showResults(texts, data);
  else {
    const { decision, question } = data;
    if (question) {
      const source = question.kind === 'free_text' ? question.source : 'application';
      log.message(
        texts.message('question', {
          tag: styleText('yellow', texts.labels.tags.question),
          source,
          message: question.message,
        }),
        { symbol: styleText('yellow', '?') },
      );
    } else if (decision.status === 'unsupported' && decision.message && decision.source) {
      log.warn(
        texts.message('notice', {
          tag: styleText('yellow', texts.labels.tags.notice),
          source: decision.source,
          message: decision.message,
        }),
      );
    } else if (data.status === 'clarified' && decision.status === 'ready') {
      log.info(tagged(texts, 'info', 'cyan', texts.message('executeHelp')));
    } else {
      log.info(texts.message('notExecuted', { status: decision.status }));
    }
  }
  log.message(
    styleText('dim', texts.message('meta', { requestId: data.requestId, revision: data.revision })),
  );
}

/** Runs the guided loop; the server URL is the first argument, `--locale` is optional. */
async function main() {
  const { values: args, positionals } = parseArgs({
    options: { locale: { type: 'string' } },
    allowPositionals: true,
  });
  const locale = selectLocale(args.locale, process.env.NUXT_PUBLIC_DEFAULT_LOCALE);
  const texts = createTexts(locale);
  const baseUrl = new URL(positionals[0] ?? 'http://localhost:3000');
  if (!['http:', 'https:'].includes(baseUrl.protocol) || baseUrl.username || baseUrl.password)
    throw new Error(texts.message('invalidServerUrl'));
  const endpoint = new URL('/api/search', baseUrl);
  const session = { cookie: undefined };
  let current;
  // Last criteria reported by the server; unknown after a failure.
  let criteria;

  printBanner();
  intro(styleText('dim', texts.labels.title));
  log.info(texts.message('connected', { endpoint: endpoint.href, locale }));
  log.message(styleText('dim', texts.message('backendRequired')));
  log.message(styleText('dim', texts.message('keys')));

  for (;;) {
    const action = await select({
      message: texts.labels.prompts.action,
      options: menuOptions(texts, current, criteria),
      // Clack's built-in key hint is English only; the localized hint is shown once at start.
      showInstructions: false,
    });
    if (isCancel(action) || action === 'exit') break;

    let input;
    if (action === 'search') {
      const refine = hasCriteria(criteria);
      const { prompts } = texts.labels;
      input = await askText(
        texts,
        refine ? prompts.refine : prompts.search,
        refine ? prompts.refinePlaceholder : prompts.searchPlaceholder,
      );
      if (input === undefined) continue;
    } else if (action === 'answer') {
      input = await askText(texts, current.question.message);
      if (input === undefined) continue;
    }

    const outcome = await send(
      texts,
      endpoint,
      session,
      buildRequest(action, current, locale, input),
    );
    const next = applyOutcome(current, outcome);
    current = next.current;
    if (outcome.type === 'response') {
      criteria = outcome.data.criteria;
      showResponse(texts, outcome.data);
    } else if (next.warning !== 'requestRejected') {
      // The server state is unclear, so its criteria are unknown as well.
      criteria = undefined;
    }
    if (next.warning) {
      log.warn(tagged(texts, 'warning', 'yellow', texts.message(next.warning)));
    }
  }
  outro(texts.message('goodbye'));
}

main().catch((error) => {
  console.error(
    error instanceof Error ? error.message : createTexts(defaultLocale).message('startupFailure'),
  );
  process.exitCode = 1;
});
