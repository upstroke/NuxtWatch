/**
 * Supported locales and catalog lookup for server and browser texts. Locale codes are TMDb
 * `language` values and are sent to TMDb unchanged. The terminal client has its own catalog.
 */
import messages from './messages.json' with { type: 'json' };

const catalogs = messages.locales;

export type Locale = keyof typeof catalogs;
export type Messages = (typeof catalogs)[Locale];

/** Checks whether a value names a locale defined in the message file. */
export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && Object.hasOwn(catalogs, value);
}

/** Lists the locale codes defined in the message file, for example for a language switcher. */
export function supportedLocales(): Locale[] {
  return Object.keys(catalogs).filter(isLocale);
}

/** Returns the catalog of a validated locale; there is no fallback to another language. */
export function getMessages(locale: Locale): Messages {
  return catalogs[locale];
}
