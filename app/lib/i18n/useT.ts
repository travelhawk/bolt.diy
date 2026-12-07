import { useStore } from '@nanostores/react';
import { useCallback } from 'react';
import { localeStore, t, type TranslationVars } from './t';

/** React hook: returns a `t` bound to the active locale and re-renders when it changes. */
export function useT() {
  const locale = useStore(localeStore);

  return useCallback((source: string, vars?: TranslationVars) => t(source, vars, locale), [locale]);
}
