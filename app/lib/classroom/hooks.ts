import { useStore } from '@nanostores/react';
import { useEffect } from 'react';
import { useRouteLoaderData } from 'react-router';
import { classroomStore, initClassroomFromLoader } from './store';
import type { ClassroomMe } from './types';
import { localeStore, normalizeLocale, type Locale } from '~/lib/i18n/t';

export interface RootData {
  locale: Locale;
  classroom: ClassroomMe | null;
}

function useRootData(): RootData {
  const data = useRouteLoaderData('root') as Partial<RootData> | undefined;

  return {
    locale: normalizeLocale(data?.locale, 'de'),
    classroom: data?.classroom ?? null,
  };
}

/**
 * Used once in root `Layout`: applies the locale before children render
 * (no hydration flicker) and mirrors the classroom session into
 * `classroomStore` on the client. The store is never written on the server,
 * so one request's session cannot leak into another's render.
 */
export function useClassroomRootSync(): RootData {
  const data = useRootData();

  if (typeof window !== 'undefined' && localeStore.get() !== data.locale) {
    localeStore.set(data.locale);
  }

  useEffect(() => {
    initClassroomFromLoader({ classroom: data.classroom });
  }, [data.classroom]);

  return data;
}

/**
 * Current classroom session for components. SSR-safe: falls back to the root
 * loader data until the client store is filled. `null` = classroom mode off.
 */
export function useClassroom(): ClassroomMe | null {
  const stored = useStore(classroomStore);
  const { classroom } = useRootData();

  return stored ?? classroom;
}
