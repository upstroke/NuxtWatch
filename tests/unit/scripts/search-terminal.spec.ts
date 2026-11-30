/** Tests the terminal-only helpers of the search console: locale selection and session cookie. */
import { describe, expect, it } from 'vitest';
import { selectLocale, sessionCookie } from '../../../scripts/search-terminal.mjs';

describe('Terminal console helpers', () => {
  // Branch coverage: explicit locale wins, then the environment, then English; unknown values fail.
  it('selects the locale without silent fallback', () => {
    expect(selectLocale('de-DE', 'en-US')).toBe('de-DE');
    expect(selectLocale(undefined, 'de-DE')).toBe('de-DE');
    expect(selectLocale(undefined, undefined)).toBe('en-US');
    expect(() => selectLocale('fr-FR', undefined)).toThrow('Unsupported locale: fr-FR');
  });

  // Branch coverage: only the search session cookie is kept.
  it('keeps only the session cookie', () => {
    expect(
      sessionCookie(
        ['other=1; Path=/', 'nuxtwatch-search=abc; Path=/api/search; HttpOnly'],
        undefined,
      ),
    ).toBe('nuxtwatch-search=abc');
    expect(sessionCookie(['other=1'], 'nuxtwatch-search=old')).toBe('nuxtwatch-search=old');
  });
});
