import { detectTaskImageMime, TASK_LIMITS, type TaskImageMime } from '~/lib/classroom/tasks';
import type { AdminTask } from '~/lib/classroom/types';
import { t } from '~/lib/i18n';

/*
 * Task form state and checks (FR-17). Mirrors the server rules so the leader
 * sees errors before saving; the server checks again.
 */

export interface TaskFormValues {
  title: string;
  body: string;
  startReleased: boolean;
}

export type TaskFormErrors = Partial<Record<'title' | 'body' | 'images', string>>;

export function emptyTaskForm(): TaskFormValues {
  return { title: '', body: '', startReleased: false };
}

export function taskToForm(task: AdminTask): TaskFormValues {
  return { title: task.title, body: task.body, startReleased: task.startReleased };
}

/** Same counting as the server: code points, title trimmed, body kept as typed. */
export function charCount(value: string): number {
  return [...value].length;
}

export function validateTaskForm(values: TaskFormValues): TaskFormErrors {
  const errors: TaskFormErrors = {};
  const title = values.title.trim();

  if (charCount(title) < 1 || charCount(title) > TASK_LIMITS.titleMaxChars) {
    errors.title = t('Please enter a title with 1 to 80 characters.');
  }

  const body = values.body.replace(/\r\n?/g, '\n').trim();

  if (charCount(body) < 1 || charCount(body) > TASK_LIMITS.bodyMaxChars) {
    errors.body = t('Please enter a task text with 1 to 4,000 characters.');
  }

  return errors;
}

async function readHead(file: Blob, bytes: number): Promise<Uint8Array> {
  const head = file.slice(0, bytes);

  if (typeof head.arrayBuffer === 'function') {
    return new Uint8Array(await head.arrayBuffer());
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(head);
  });
}

/**
 * Check one image before upload: size first, then the real type from the
 * magic bytes (a renamed file is rejected like on the server).
 */
export async function checkTaskImage(
  file: Blob,
): Promise<{ ok: true; mime: TaskImageMime } | { ok: false; message: string }> {
  if (file.size === 0) {
    return { ok: false, message: t('Please choose an image.') };
  }

  if (file.size > TASK_LIMITS.imageMaxBytes) {
    return { ok: false, message: t('The image is too large (max. 3 MB).') };
  }

  let mime: TaskImageMime | null = null;

  try {
    mime = detectTaskImageMime(await readHead(file, 16));
  } catch {
    mime = null;
  }

  return mime ? { ok: true, mime } : { ok: false, message: t('Only PNG, JPG or WebP images are allowed.') };
}

/** Display number of a task: its place in creation order, starting at 1. */
export function taskNumbers(tasks: Pick<AdminTask, 'id' | 'position'>[]): Map<string, number> {
  const sorted = [...tasks].sort((a, b) => a.position - b.position);

  return new Map(sorted.map((task, index) => [task.id, index + 1]));
}
