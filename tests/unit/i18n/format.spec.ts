/** Tests locale formatting of dates, ratings and counts shared by all interfaces. */
import { afterEach, describe, expect, it } from 'vitest';
import { formatCount, formatDate, formatRating, missingValue } from '@lib/i18n/format';

const originalTimeZone = process.env.TZ;

afterEach(() => {
  process.env.TZ = originalTimeZone;
});

describe('formatDate', () => {
  // Statement coverage: calendar dates follow the locale's medium date style.
  it('formats a calendar date per locale', () => {
    expect(formatDate('2016-11-10', 'de-DE')).toBe('10.11.2016');
    expect(formatDate('2016-11-10', 'en-US')).toBe('Nov 10, 2016');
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
