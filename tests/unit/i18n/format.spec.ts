/** Tests locale formatting of dates, ratings and counts shared by all interfaces. */
import { afterEach, describe, expect, it } from 'vitest';
import {
  createFormatter,
  formatCount,
  formatDate,
  formatRating,
  missingValue,
} from '@lib/i18n/format';

const originalTimeZone = process.env.TZ;

afterEach(() => {
  process.env.TZ = originalTimeZone;
});

describe('formatDate', () => {
  // Statement coverage: calendar dates are numeric with two-digit day and month and a four-digit year.
  it('formats a calendar date per locale', () => {
    expect(formatDate('2016-11-10', 'de-DE')).toBe('10.11.2016');
    expect(formatDate('2021-09-05', 'de-DE')).toBe('05.09.2021');
    expect(formatDate('2021-09-05', 'en-US')).toBe('09/05/2021');
  });

  // Branch coverage: a date without time zone keeps its day west of UTC.
  it('keeps the calendar day in every time zone', () => {
    process.env.TZ = 'America/Los_Angeles';
    expect(formatDate('2016-11-10', 'de-DE')).toBe('10.11.2016');
  });

  // Branch coverage: absent, malformed and impossible dates show the dash.
  it.each([null, undefined, '', '10.11.2016', '2021-02-30'])('shows the dash for %o', (value) => {
    expect(formatDate(value, 'de-DE')).toBe(missingValue);
  });
});

describe('formatRating and formatCount', () => {
  // Statement coverage: ratings keep one decimal place, counts are grouped per locale.
  it('formats numbers per locale', () => {
    expect(formatRating(7.94, 'de-DE')).toBe('7,9');
    expect(formatRating(8, 'en-US')).toBe('8.0');
    expect(formatCount(1236, 'de-DE')).toBe('1.236');
    expect(formatCount(1236, 'en-US')).toBe('1,236');
  });

  // Branch coverage: a missing rating shows the dash.
  it.each([null, undefined])('shows the dash for rating %o', (value) => {
    expect(formatRating(value, 'en-US')).toBe(missingValue);
  });
});

describe('createFormatter', () => {
  // Statement coverage: the bound formatter applies its locale and the shared fallback.
  it('formats with the bound locale', () => {
    const format = createFormatter('de-DE');
    expect(format.date('2021-09-05')).toBe('05.09.2021');
    expect(format.rating(7.787)).toBe('7,8');
    expect(format.rating(null)).toBe(missingValue);
    expect(format.count(1332)).toBe('1.332');
  });
});
