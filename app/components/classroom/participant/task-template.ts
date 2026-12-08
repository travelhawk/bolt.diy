import { rememberTakenTask } from './room-tasks';
import { createProjectChat } from '~/components/classroom/share/remix';
import type { RoomTask, TaskTemplateFiles } from '~/lib/classroom/types';
import { t } from '~/lib/i18n/t';

/*
 * "Mit Vorlage starten" (FR-19): load the task's start template, create a new
 * chat with its files as snapshot and open it; the chat restore installs and
 * starts the preview. The task counts as taken over (FR-17): after the page
 * load the chat puts title, text and images into the input. No AI request.
 */

export class TemplateRequestError extends Error {
  constructor(readonly status: number) {
    super(`template request failed: ${status}`);
    this.name = 'TemplateRequestError';
  }
}

/** IndexedDB is not available (private mode): no workspace can be created. */
export class StorageBlockedError extends Error {
  constructor() {
    super('storage blocked');
    this.name = 'StorageBlockedError';
  }
}

export async function fetchTaskTemplate(taskId: string, fetchImpl: typeof fetch = fetch): Promise<TaskTemplateFiles> {
  const response = await fetchImpl(`/api/classroom/tasks/${encodeURIComponent(taskId)}/template`, {
    credentials: 'same-origin',
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new TemplateRequestError(response.status);
  }

  return (await response.json()) as TaskTemplateFiles;
}

/* ---------- takeover across the page load ---------- */

const PENDING_KEY = 'cmd.diy.tasks.pendingTakeover';

function savePendingTakeover(chatId: string, task: RoomTask): void {
  try {
    window.sessionStorage.setItem(PENDING_KEY, JSON.stringify({ chatId, task }));
  } catch {
    // Storage blocked: the workspace still opens, the input stays empty.
  }
}

/** The task to take over in this chat after "Mit Vorlage starten", once; null otherwise. */
export function takePendingTakeover(chatId: string | undefined): RoomTask | null {
  if (!chatId) {
    return null;
  }

  try {
    const raw = window.sessionStorage.getItem(PENDING_KEY);
    const parsed = raw ? (JSON.parse(raw) as { chatId?: unknown; task?: RoomTask }) : null;

    if (!parsed || parsed.chatId !== chatId || typeof parsed.task?.id !== 'string') {
      return null;
    }

    window.sessionStorage.removeItem(PENDING_KEY);

    return parsed.task;
  } catch {
    return null;
  }
}

/** Create the workspace for the task's template. Returns the new chat's urlId. */
export async function startTaskWithTemplate(
  database: IDBDatabase,
  task: RoomTask,
  roomId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const template = await fetchTaskTemplate(task.id, fetchImpl);

  const { urlId, id } = await createProjectChat(database, {
    title: task.title,
    userText: t('Start template for "{title}"', { title: task.title }),
    assistantText: t('Loaded the start template "{title}". You can now change it.', { title: template.title }),
    files: template.files,
  });

  rememberTakenTask(id, { id: task.id, title: task.title }, roomId);
  savePendingTakeover(id, task);

  return urlId;
}

/** Button action: create the workspace and open it with a full page load, so the preview starts fresh. */
export async function openTaskTemplate(task: RoomTask, roomId: string): Promise<void> {
  const { db } = await import('~/lib/persistence');

  if (!db) {
    throw new StorageBlockedError();
  }

  const urlId = await startTaskWithTemplate(db, task, roomId);
  window.location.assign(`/chat/${urlId}`);
}
