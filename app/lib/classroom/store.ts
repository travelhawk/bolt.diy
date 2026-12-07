import { atom, computed } from 'nanostores';
import type { ClassroomMe } from './types';

/*
 * Client view of the classroom session. Filled from the root loader on first
 * render and refreshed from GET /api/classroom/me (e.g. after each chat to
 * update the budget).
 *
 * `null` means classroom mode is off (plain bolt.diy) or not loaded yet.
 */
export const classroomStore = atom<ClassroomMe | null>(null);

/** True while the browser has a participant session. */
export const isParticipantStore = computed(classroomStore, (value) => value?.mode === 'participant');

/** Set the store from root loader data (`{ classroom }` or the payload itself). */
export function initClassroomFromLoader(data: { classroom?: ClassroomMe | null } | ClassroomMe | null | undefined) {
  if (!data) {
    return;
  }

  const value = 'mode' in data ? data : data.classroom;

  if (value === undefined) {
    return;
  }

  /* Avoid needless re-renders when the loader returns the same session. */
  const current = classroomStore.get();

  if (current && value && JSON.stringify(current) === JSON.stringify(value)) {
    return;
  }

  classroomStore.set(value);
}

let inflight: Promise<ClassroomMe | null> | undefined;

const EDITOR_PATH = /^\/(?:$|chat\/|git(?:$|\/)|starter(?:$|\/))/;

/**
 * The participant session ended while the editor is open (room deleted or
 * closed and purged, "Leave" in another tab). The editor must never fall back
 * to plain bolt.diy with provider and key settings, so it goes to /start.
 * Returns true when it navigated away.
 */
export function leaveEditorIfSessionEnded(
  previous: ClassroomMe | null,
  next: ClassroomMe,
  location: Pick<Location, 'pathname' | 'assign'> | undefined = globalThis.window?.location,
): boolean {
  if (
    !location ||
    previous?.mode !== 'participant' ||
    next.mode === 'participant' ||
    !EDITOR_PATH.test(location.pathname)
  ) {
    return false;
  }

  location.assign('/start');

  return true;
}

/** Reload the session (room, participant, budget) from the server. Keeps the old value on failure. */
export function refreshClassroom(): Promise<ClassroomMe | null> {
  if (inflight) {
    return inflight;
  }

  inflight = (async () => {
    try {
      const response = await fetch('/api/classroom/me', { credentials: 'same-origin', cache: 'no-store' });

      if (response.status === 404) {
        classroomStore.set(null);
        return null;
      }

      if (!response.ok) {
        return classroomStore.get();
      }

      const data = (await response.json()) as ClassroomMe;

      if (leaveEditorIfSessionEnded(classroomStore.get(), data)) {
        return classroomStore.get();
      }

      classroomStore.set(data);

      return data;
    } catch {
      return classroomStore.get();
    } finally {
      inflight = undefined;
    }
  })();

  return inflight;
}
