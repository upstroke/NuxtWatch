/** Reads the configured default locale; request-specific locales are validated by the routes. */
import type { H3Event } from 'h3';
import { localeSchema } from '@lib/schemas/locale';
import type { Locale } from '@lib/i18n/locale';

/**
 * Returns the validated default locale from `NUXT_PUBLIC_DEFAULT_LOCALE`.
 *
 * @throws When the configured value is not a locale of the message file.
 */
export function getDefaultLocale(event: H3Event): Locale {
  return localeSchema.parse(useRuntimeConfig(event).public.defaultLocale);
}
