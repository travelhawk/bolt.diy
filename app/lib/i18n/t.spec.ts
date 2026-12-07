import { afterEach, describe, expect, it, vi } from 'vitest';
import { readDefaultLocale, resolveDefaultLocale } from './t';

describe('default locale', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('is German in classroom mode and English when classroom mode is off', () => {
    expect(resolveDefaultLocale(undefined, true)).toBe('de');
    expect(resolveDefaultLocale(undefined, false)).toBe('en');
    expect(resolveDefaultLocale('', false)).toBe('en');
  });

  it('prefers an explicit DEFAULT_LOCALE', () => {
    expect(resolveDefaultLocale('en', true)).toBe('en');
    expect(resolveDefaultLocale('de-DE', false)).toBe('de');
    expect(resolveDefaultLocale('fr', false)).toBe('en');
  });

  it('reads CLASSROOM_MODE and DEFAULT_LOCALE from process.env', () => {
    vi.stubEnv('DEFAULT_LOCALE', '');

    vi.stubEnv('CLASSROOM_MODE', 'off');
    expect(readDefaultLocale()).toBe('en');

    vi.stubEnv('CLASSROOM_MODE', 'on');
    expect(readDefaultLocale()).toBe('de');

    vi.stubEnv('CLASSROOM_MODE', '');
    expect(readDefaultLocale()).toBe('de');

    vi.stubEnv('CLASSROOM_MODE', 'off');
    vi.stubEnv('DEFAULT_LOCALE', 'de');
    expect(readDefaultLocale()).toBe('de');
  });
});
