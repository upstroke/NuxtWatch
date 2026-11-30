/** Checks message catalogs and placeholder filling shared by server, browser and terminal client. */
import { describe, expect, it } from 'vitest';
import messages from '@lib/i18n/messages.json' with { type: 'json' };
import cliText from '../../../scripts/i18n/cli.json' with { type: 'json' };
import { formatMessage, messagePlaceholders } from '@lib/i18n/format';
import { isLocale, supportedLocales } from '@lib/i18n/locale';

/** Flattens a catalog to `path → sorted placeholders`, so locales can be compared structurally. */
function shape(value: unknown, path = ''): Record<string, string[]> {
  if (typeof value === 'string') return { [path]: messagePlaceholders(value).sort() };
  if (!value || typeof value !== 'object') return { [path]: ['<invalid>'] };
  return Object.assign(
    {},
    ...Object.entries(value).map(([key, child]) => shape(child, path ? `${path}.${key}` : key)),
  );
}

describe('Message catalogs', () => {
  // Branch coverage: every locale of each file has the same keys and placeholders as the first one.
  it.each([
    { file: 'messages.json', catalog: messages },
    { file: 'cli.json', catalog: cliText },
  ])('$file defines identical keys and placeholders in every locale', ({ catalog }) => {
    const [reference, ...others] = Object.values(catalog.locales).map((locale) => {
      const { languageShortCode: _code, ...texts } = locale;
      return shape(texts);
    });
    expect(Object.keys(reference ?? {}).length).toBeGreaterThan(0);
    for (const other of others) expect(other).toEqual(reference);
  });

  // Branch coverage: server/browser and terminal catalogs offer the same locales.
  it('offers the same locales to the application and the terminal client', () => {
    expect(supportedLocales()).toEqual(Object.keys(cliText.locales));
    expect(isLocale('de-DE')).toBe(true);
    expect(isLocale('xx-XX')).toBe(false);
    expect(isLocale('toString')).toBe(false);
  });
});

describe('formatMessage', () => {
  // Statement coverage: placeholders are replaced by their values, repeated ones included.
  it('fills every placeholder', () => {
    expect(formatMessage('{n}: {label} (/select {n})', { n: 2, label: 'Movie' })).toBe(
      '2: Movie (/select 2)',
    );
  });

  // Branch coverage: a missing value is an error instead of a visible placeholder.
  it('rejects a missing value', () => {
    expect(() => formatMessage('Poster of {title}')).toThrow('Missing message value: title');
  });
});
