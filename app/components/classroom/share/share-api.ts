import type { ClassroomErrorBody, SharedFiles, SharedProject } from '~/lib/classroom/types';
import { t } from '~/lib/i18n';

/*
 * Client calls for sharing (FR-11). Server messages are already German;
 * the fallbacks here cover network errors and responses without a body
 * (e.g. the 413 from the server's body limit).
 */

export type ApiResult<T> = ({ ok: true } & T) | { ok: false; status: number; code: string; message: string };

async function readError(response: Response): Promise<{ code: string; message: string }> {
  let body: Partial<ClassroomErrorBody> | undefined;

  try {
    body = (await response.json()) as Partial<ClassroomErrorBody>;
  } catch {
    body = undefined;
  }

  const code = typeof body?.code === 'string' ? body.code : response.status === 413 ? 'too_large' : 'unknown';

  if (code === 'too_large') {
    /* The route names the limit; the server's generic body-limit text does not help, so replace it. */
    const generic = new Set(['', 'The request is too large.', 'Die Anfrage ist zu groß.']);
    const serverMessage = typeof body?.message === 'string' ? body.message : '';

    return {
      code,
      message: generic.has(serverMessage)
        ? t('The project is too large to share. Remove large files and try again.')
        : serverMessage,
    };
  }

  if (code === 'room_closed') {
    return { code, message: t('Sharing is only possible while the room is open.') };
  }

  if (typeof body?.message === 'string' && body.message && code !== 'not_found') {
    return { code, message: body.message };
  }

  if (response.status === 401) {
    return { code: 'no_session', message: t('Please join the room again to share.') };
  }

  return { code, message: t('Sharing did not work. Please try again.') };
}

export async function postShare(input: {
  title: string;
  files: SharedFiles;

  /** Task the project belongs to (FR-17); null = "Ohne Aufgabe". */
  taskId?: string | null;
  signal?: AbortSignal;
}): Promise<ApiResult<{ id: string; url: string; taskId: string | null }>> {
  let response: Response;

  try {
    response = await fetch('/api/classroom/share', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: input.title, files: input.files, taskId: input.taskId ?? null }),
      signal: input.signal,
    });
  } catch {
    return {
      ok: false,
      status: 0,
      code: 'network',
      message: t('No connection to the server. Check your internet and try again.'),
    };
  }

  if (!response.ok) {
    return { ok: false, status: response.status, ...(await readError(response)) };
  }

  const data = (await response.json()) as { id: string; url: string; taskId?: string | null };

  return { ok: true, id: data.id, url: data.url, taskId: data.taskId ?? null };
}

export async function fetchSharedProject(
  id: string,
  signal?: AbortSignal,
): Promise<ApiResult<{ project: SharedProject }>> {
  let response: Response;

  try {
    response = await fetch(`/api/classroom/share/${encodeURIComponent(id)}`, {
      credentials: 'same-origin',
      signal,
    });
  } catch {
    return {
      ok: false,
      status: 0,
      code: 'network',
      message: t('No connection to the server. Check your internet and try again.'),
    };
  }

  if (response.status === 404) {
    return { ok: false, status: 404, code: 'share_not_found', message: t('Shared project not found.') };
  }

  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      code: 'unknown',
      message: t('The project could not be loaded. Please reload the page.'),
    };
  }

  return { ok: true, project: (await response.json()) as SharedProject };
}
