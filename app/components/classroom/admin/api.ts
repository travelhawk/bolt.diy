import type { ClassroomErrorBody } from '~/lib/classroom/types';
import { t } from '~/lib/i18n';

/*
 * Client helper for the admin APIs (/api/classroom/admin/*). Errors carry the
 * German server message; a lost admin session sends the browser to the login.
 */

export class AdminApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly field?: string;

  constructor(status: number, code: string, message: string, field?: string) {
    super(message);
    this.name = 'AdminApiError';
    this.status = status;
    this.code = code;
    this.field = field;
  }
}

export const LOGIN_PATH = '/admin/login';

function redirectToLogin() {
  if (typeof window !== 'undefined' && window.location.pathname !== LOGIN_PATH) {
    window.location.assign(LOGIN_PATH);
  }
}

export async function adminRequest<T>(
  path: string,
  options: { method?: string; body?: unknown; rawBody?: Blob; signal?: AbortSignal } = {},
): Promise<T> {
  let response: Response;

  try {
    response = await fetch(path, {
      method: options.method ?? 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: options.body === undefined ? undefined : { 'Content-Type': 'application/json' },

      // `rawBody` sends a file as it is (task images; the server reads the type from the bytes).
      body: options.rawBody ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }

    throw new AdminApiError(0, 'network_error', t('No connection to the server. Check your network and try again.'));
  }

  let data: unknown = null;

  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const body = (data ?? {}) as Partial<ClassroomErrorBody>;
    const code = typeof body.code === 'string' ? body.code : 'error';

    if (response.status === 401 && code === 'no_admin_session') {
      redirectToLogin();
    }

    throw new AdminApiError(
      response.status,
      code,
      typeof body.message === 'string' && body.message ? body.message : t('Something went wrong. Please try again.'),
      typeof body.field === 'string' ? body.field : undefined,
    );
  }

  return data as T;
}

export function errorMessage(error: unknown): string {
  return error instanceof AdminApiError ? error.message : t('Something went wrong. Please try again.');
}
