/** Validates locale values from requests and runtime configuration against the message file. */
import { z } from 'zod';
import { isLocale } from '@lib/i18n/locale';
import type { Locale } from '@lib/i18n/locale';

export const localeSchema = z.custom<Locale>((value) => isLocale(value), 'Unsupported locale');
