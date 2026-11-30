/**
 * Locale formatting shared by the server, the browser and the terminal client: `{name}`
 * placeholders in catalog messages, calendar dates, ratings and counts. Framework-free; uses only
 * the standard `Intl` API.
 */

const placeholderPattern = /\{(\w+)\}/g;

/**
 * Replaces every `{name}` placeholder with its value.
 *
 * @throws When a placeholder has no value, so an incomplete message never reaches a user.
 */
export function formatMessage(
  template: string,
  values: Record<string, string | number> = {},
): string {
  return template.replace(placeholderPattern, (_match, name: string) => {
    if (!Object.hasOwn(values, name)) throw new Error(`Missing message value: ${name}`);
    return String(values[name]);
  });
}

/** Lists the placeholder names of a message in order of appearance, for catalog checks. */
export function messagePlaceholders(template: string): string[] {
  return [...template.matchAll(placeholderPattern)].map((match) => match[1] ?? '');
}

/** Shown for a missing date or rating in every locale. */
export const missingValue = '—';

/**
 * Formats a calendar date such as `2016-11-10` numerically with a four-digit year (`10.11.2016`,
 * `11/10/2016`), so dates stay short and equally wide in cards and tables. TMDb dates have no time
 * zone; formatting in UTC keeps the same day in every time zone.
 *
 * @returns The formatted date, or `missingValue` when the date is absent or invalid.
 */
export function formatDate(isoDate: string | null | undefined, locale: string): string {
  const match = isoDate ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate) : null;
  if (!match) return missingValue;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  // Date.UTC rolls impossible days over (2021-02-30 → 2 March); reject them instead.
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return missingValue;
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'UTC',
  }).format(date);
}

/**
 * Formats a rating with one decimal place (`7,9` or `7.9`).
 *
 * @returns The formatted rating, or `missingValue` when it is absent.
 */
export function formatRating(rating: number | null | undefined, locale: string): string {
  if (rating === null || rating === undefined || !Number.isFinite(rating)) return missingValue;
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(rating);
}

/** Formats a whole count with locale grouping (`1.236` or `1,236`). */
export function formatCount(count: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(count);
}

/**
 * Binds the formatters to one locale, so interfaces format without passing the locale each time
 * and never handle missing values themselves. The terminal console creates one per session; a
 * browser composable recreates it when the locale changes.
 */
export function createFormatter(locale: string) {
  return {
    date: (value: string | null | undefined) => formatDate(value, locale),
    rating: (value: number | null | undefined) => formatRating(value, locale),
    count: (value: number) => formatCount(value, locale),
  };
}
