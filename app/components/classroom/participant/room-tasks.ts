import { atom } from 'nanostores';
import type { RoomTask, RoomTaskList } from '~/lib/classroom/types';

/*
 * Room tasks for participants (FR-17): the released tasks of the own room,
 * kept fresh by polling GET /api/classroom/tasks with the change marker. The
 * header's task panel runs the polling; the share dialog and the chat read
 * the same store.
 */

/** A newly released task must show up within 10 s. */
export const TASKS_POLL_MS = 5000;

/** A poll that hangs longer is cancelled, so the next one can run (and the list shows as stale). */
export const TASKS_POLL_TIMEOUT_MS = 8000;

export interface RoomTasksState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  tasks: RoomTask[];
  currentTaskId: string | null;
  marker?: string;

  /** The last refresh failed; the list shown is the previous one. */
  stale: boolean;
}

export const roomTasksStore = atom<RoomTasksState>({ status: 'idle', tasks: [], currentTaskId: null, stale: false });

export class TasksRequestError extends Error {
  constructor(readonly status: number) {
    super(`tasks request failed: ${status}`);
    this.name = 'TasksRequestError';
  }
}

export async function fetchRoomTasks(since?: string, signal?: AbortSignal): Promise<RoomTaskList> {
  const url = since ? `/api/classroom/tasks?since=${encodeURIComponent(since)}` : '/api/classroom/tasks';
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', signal });

  if (!response.ok) {
    throw new TasksRequestError(response.status);
  }

  return (await response.json()) as RoomTaskList;
}

/* ---------- seen tasks (badge) ---------- */

/** A task counts as new again when it is released again (new releasedAt). */
export function taskSeenKey(task: Pick<RoomTask, 'id' | 'releasedAt'>): string {
  return `${task.id}:${task.releasedAt}`;
}

const SEEN_PREFIX = 'cmd.diy.tasks.seen.';

/** Seen task keys of a room; null when nothing was stored yet (first visit) or storage is blocked. */
export function loadSeenTasks(roomId: string): Set<string> | null {
  try {
    const raw = window.localStorage.getItem(SEEN_PREFIX + roomId);

    if (raw === null) {
      return null;
    }

    const parsed = JSON.parse(raw) as unknown;

    return new Set(Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : []);
  } catch {
    return null;
  }
}

export function saveSeenTasks(roomId: string, keys: Iterable<string>): void {
  try {
    window.localStorage.setItem(SEEN_PREFIX + roomId, JSON.stringify([...keys].slice(-100)));
  } catch {
    // Storage blocked: the badge then only lives for this page view.
  }
}

/* ---------- last taken-over task per chat (share assignment) ---------- */

export interface TakenTask {
  id: string;
  title: string;
}

const TAKEN_PREFIX = 'cmd.diy.tasks.taken.';

/*
 * Stored with the room it was taken over in: browser chats outlive rooms, and
 * a task id from another room must not be preselected when sharing.
 */
interface StoredTakenTask extends TakenTask {
  roomId?: string;
}

/** Taken over in a chat that has no id yet (a new chat before its first message). */
let pendingTaken: StoredTakenTask | null = null;

function readTaken(chatId: string): StoredTakenTask | null {
  try {
    const raw = window.localStorage.getItem(TAKEN_PREFIX + chatId);
    const parsed = raw ? (JSON.parse(raw) as Partial<StoredTakenTask>) : null;

    return parsed && typeof parsed.id === 'string' && typeof parsed.title === 'string'
      ? { id: parsed.id, title: parsed.title, roomId: typeof parsed.roomId === 'string' ? parsed.roomId : undefined }
      : null;
  } catch {
    return null;
  }
}

function writeTaken(chatId: string, task: StoredTakenTask): void {
  try {
    window.localStorage.setItem(TAKEN_PREFIX + chatId, JSON.stringify(task));
  } catch {
    // Storage blocked: the share dialog then starts with "Ohne Aufgabe".
  }
}

/** Remember the task taken over in this chat (project), in the given room. */
export function rememberTakenTask(chatId: string | undefined, task: TakenTask, roomId?: string): void {
  const stored: StoredTakenTask = { id: task.id, title: task.title, ...(roomId ? { roomId } : {}) };

  if (chatId) {
    writeTaken(chatId, stored);
  } else {
    pendingTaken = stored;
  }
}

/**
 * The task last taken over in this chat, or null. With `roomId`, a task taken
 * over in another room (or stored without a room) counts as none.
 */
export function getTakenTask(chatId: string | undefined, roomId?: string): TakenTask | null {
  const stored = chatId ? readTaken(chatId) : pendingTaken;

  if (!stored || (roomId !== undefined && stored.roomId !== roomId)) {
    return null;
  }

  return { id: stored.id, title: stored.title };
}

function currentPathname(): string {
  return typeof window === 'undefined' ? '' : window.location.pathname;
}

/**
 * Follow the chat id: a new chat gets its id with the first message, while
 * the page still shows the start URL; a task taken over before that belongs
 * to it. An existing project opened from the history gets its id on its own
 * /chat/ URL; it keeps its own task and the pending one is dropped, as when
 * leaving to another new chat.
 */
export function onChatIdChange(
  previous: string | undefined,
  next: string | undefined,
  pathname: string = currentPathname(),
): void {
  if (!previous && next && pendingTaken) {
    const created = !pathname.startsWith('/chat/');

    if (created && !readTaken(next)) {
      writeTaken(next, pendingTaken);
    }

    pendingTaken = null;
  } else if (previous && !next) {
    pendingTaken = null;
  }
}

/** Test helper. */
export function resetRoomTasksForTests(): void {
  pendingTaken = null;
  roomTasksStore.set({ status: 'idle', tasks: [], currentTaskId: null, stale: false });
}
