/*
 * i18n entry point for UI code. Server modules should import from
 * `~/lib/i18n/t` (no React) instead.
 */
export { getLocale, localeStore, LOCALES, normalizeLocale, setLocale, t } from './t';
export type { Locale, TranslationVars } from './t';
export { useT } from './useT';
export { formatDateTime, formatUsd } from './format';
