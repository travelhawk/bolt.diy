import { afterEach, describe, expect, it } from 'vitest';
import { de } from './de';
import { formatDateTime, formatUsd } from './format';
import { localeStore, normalizeLocale, setLocale, t } from './t';

describe('i18n', () => {
  afterEach(() => setLocale('de'));

  it('translates to German and falls back to the English source', () => {
    setLocale('de');
    expect(t('Your budget is used up.')).toBe('Dein Budget ist aufgebraucht.');
    expect(t('Some untranslated text')).toBe('Some untranslated text');
  });

  it('interpolates variables and keeps unknown placeholders', () => {
    expect(t('{name} (copy)', { name: 'Kurs' })).toBe('Kurs (Kopie)');
    expect(t('Hello {who} {missing}', { who: 'Anna' })).toBe('Hello Anna {missing}');
  });

  it('returns English when the locale is en', () => {
    setLocale('en');
    expect(localeStore.get()).toBe('en');
    expect(t('Your budget is used up.')).toBe('Your budget is used up.');
    expect(t('Your budget is used up.', undefined, 'de')).toBe('Dein Budget ist aufgebraucht.');
  });

  it('normalizes locales', () => {
    expect(normalizeLocale('en-US')).toBe('en');
    expect(normalizeLocale('fr')).toBe('de');
    expect(normalizeLocale(undefined, 'en')).toBe('en');
  });

  it('formats USD and dates in de-DE', () => {
    expect(formatUsd(1.5, 'de').replace(/\s/g, ' ')).toBe('1,50 $');
    expect(formatUsd(Number.NaN, 'de').replace(/\s/g, ' ')).toBe('0,00 $');
    expect(formatUsd(0.000455, 'de').replace(/\s/g, ' ')).toBe('0,0005 $');
    expect(formatUsd(0, 'de').replace(/\s/g, ' ')).toBe('0,00 $');
    expect(formatDateTime(Date.UTC(2026, 11, 6, 13, 30), 'de', 'UTC')).toBe('06.12.2026, 13:30');
  });

  it('has no empty German entries', () => {
    for (const [source, translation] of Object.entries(de)) {
      expect(translation.trim(), source).not.toBe('');
    }
  });
});
