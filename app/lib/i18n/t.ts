import { atom } from 'nanostores';
import { de } from './de';

/*
 * Core translation function. Kept free of React so `.server` modules can use
 * it. Keys are the English source text: a missing German entry falls back to
 * the English source, so upstream text changes never break a screen.
 */

export type Locale = 'de' | 'en';

export const LOCALES: readonly Locale[] = ['de', 'en'];

const dictionaries: Record<Locale, Record<string, string>> = {
  de,
  en: {},
};

export function normalizeLocale(value: unknown, fallback: Locale = 'de'): Locale {
  if (typeof value !== 'string') {
    return fallback;
  }

  const short = value.trim().toLowerCase().slice(0, 2);

  return short === 'en' || short === 'de' ? short : fallback;
}

function readDefaultLocale(): Locale {
  try {
    const env = typeof process !== 'undefined' ? process.env : undefined;
    return normalizeLocale(env?.DEFAULT_LOCALE, 'de');
  } catch {
    return 'de';
  }
}

export const localeStore = atom<Locale>(readDefaultLocale());

export function setLocale(locale: Locale | string) {
  localeStore.set(normalizeLocale(locale));
}

export function getLocale(): Locale {
  return localeStore.get();
}

export type TranslationVars = Record<string, string | number>;

function interpolate(text: string, vars?: TranslationVars) {
  if (!vars) {
    return text;
  }

  return text.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : match,
  );
}

/**
 * Translate an English source string into the active locale.
 *
 * `{name}` placeholders are filled from `vars`. Pass `locale` to translate for
 * a locale other than the active one.
 */
export function t(source: string, vars?: TranslationVars, locale: Locale = localeStore.get()): string {
  const dictionary = dictionaries[locale];

  const translated =
    dictionary && Object.prototype.hasOwnProperty.call(dictionary, source) ? dictionary[source] : source;

  return interpolate(translated, vars);
}
