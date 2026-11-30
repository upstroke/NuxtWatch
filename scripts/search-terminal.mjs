/**
 * Terminal-only helpers of the search console: locale selection from arguments and environment,
 * the console's own text catalog and the session cookie. Shared client logic is in
 * `src/lib/search-client/actions.ts`.
 */
import { createFormatter, formatMessage } from '../src/lib/i18n/format.ts';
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

/**
 * Binds the console's catalog and the shared formatters to one locale: `message` fills `{name}`
 * placeholders, `format` formats dates, ratings and counts including missing values.
 */
export function createTexts(locale) {
  const catalog = catalogs[locale];
  return {
    locale,
    labels: catalog.labels,
    message: (key, values) => formatMessage(catalog.messages[key], values),
    format: createFormatter(locale),
  };
}

/**
 * Keeps only the session cookie from `Set-Cookie` headers; other cookies are ignored. Browsers
 * manage cookies themselves, so this stays terminal-only.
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
