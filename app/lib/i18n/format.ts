import { getLocale, type Locale } from './t';

const BCP47: Record<Locale, string> = {
  de: 'de-DE',
  en: 'en-US',
};

/** BCP 47 tag for the current UI locale, for toLocale*String calls. */
export function localeTag(locale: Locale = getLocale()): string {
  return BCP47[locale];
}

/** Format a USD amount, e.g. `1,23 $` in German. */
export function formatUsd(amount: number, locale: Locale = getLocale()): string {
  const value = Number.isFinite(amount) ? amount : 0;

  // Amounts below one cent (typical for single AI requests) keep up to 4 decimals instead of showing 0,00 $.
  const tiny = value !== 0 && Math.abs(value) < 0.01;

  return new Intl.NumberFormat(BCP47[locale], {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: tiny ? 4 : 2,
  }).format(value);
}

/** Format a timestamp (ms) as date and time, e.g. `06.12.2026, 14:30` in German. */
export function formatDateTime(ms: number, locale: Locale = getLocale(), timeZone?: string): string {
  return new Intl.DateTimeFormat(BCP47[locale], {
    dateStyle: 'medium',
    timeStyle: 'short',
    ...(timeZone ? { timeZone } : {}),
  }).format(new Date(ms));
}
