import { t } from '~/lib/i18n/t';

/*
 * Join request + German error texts for /r/:slug (FR-07). Kept free of React
 * so the mapping is easy to test.
 */

export const NAME_MAX_CHARS = 40;
export const NAME_STORAGE_KEY = 'coderaum_name';

/** Loader data of /r/:slug (filled by app/lib/.server/classroom/participant-pages.ts). */
export type JoinPageRoom = { state: 'open' | 'closed'; name: string } | { state: 'not_found' } | { state: 'error' };

export interface JoinPageData {
  slug: string;
  room: JoinPageRoom;
}

export type JoinField = 'password' | 'name';

export interface JoinFailure {
  code: string;
  message: string;
  field?: JoinField;
}

export interface JoinSuccess {
  roomName: string;
  participantName: string;
}

export function normalizeName(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

/** Client-side check before sending. Returns null when the input is fine. */
export function validateJoinInput(input: { password: string; name: string }): JoinFailure | null {
  if (!input.password.trim()) {
    return { code: 'missing_password', message: t('Please enter the room password.'), field: 'password' };
  }

  const name = normalizeName(input.name);

  if (name.length < 1 || [...name].length > NAME_MAX_CHARS) {
    return { code: 'invalid_name', message: t('Please enter a name with 1 to 40 characters.'), field: 'name' };
  }

  return null;
}

function retryMinutes(retryAfter: string | null): number | undefined {
  const seconds = Number(retryAfter);
  return Number.isFinite(seconds) && seconds > 0 ? Math.max(1, Math.ceil(seconds / 60)) : undefined;
}

/** German message for a failed join response (code from the API, HTTP status as fallback). */
export function joinErrorFromResponse(
  status: number,
  body: { code?: unknown; message?: unknown; field?: unknown } | null,
  retryAfter: string | null = null,
): JoinFailure {
  const code = typeof body?.code === 'string' ? body.code : '';
  const serverMessage = typeof body?.message === 'string' ? body.message : '';

  if (code === 'wrong_password' || (!code && status === 401)) {
    return { code: 'wrong_password', message: t('Wrong password. Please check it and try again.'), field: 'password' };
  }

  if (code === 'room_closed') {
    return { code, message: t('This room is closed. Ask the leader for a new link.') };
  }

  if (code === 'room_not_found' || (!code && status === 404)) {
    return { code: 'room_not_found', message: t('Room not found. Please check the link.') };
  }

  if (code === 'rate_limited' || status === 429) {
    const minutes = retryMinutes(retryAfter);

    return {
      code: 'rate_limited',
      message: minutes
        ? t('Too many failed attempts. Please wait {minutes} min and try again.', { minutes })
        : serverMessage || t('Too many failed attempts. Please wait a few minutes and try again.'),
    };
  }

  if (code === 'invalid_name') {
    return {
      code,
      message: serverMessage || t('Please enter a name with 1 to 40 characters.'),
      field: 'name',
    };
  }

  return { code: code || 'unknown', message: t('Something went wrong. Please try again.') };
}

export function networkJoinError(): JoinFailure {
  return {
    code: 'network',
    message: t('No connection to the server. Please check your internet connection and try again.'),
  };
}

/** POST /api/classroom/join. Resolves with the result or a German failure. */
export async function requestJoin(input: {
  slug: string;
  password: string;
  name: string;
}): Promise<{ ok: true; data: JoinSuccess } | { ok: false; error: JoinFailure }> {
  let response: Response;

  try {
    response = await fetch('/api/classroom/join', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: input.slug, password: input.password.trim(), name: normalizeName(input.name) }),
    });
  } catch {
    return { ok: false, error: networkJoinError() };
  }

  let body: Record<string, unknown> | null = null;

  try {
    body = (await response.json()) as Record<string, unknown>;
  } catch {
    body = null;
  }

  if (!response.ok) {
    return { ok: false, error: joinErrorFromResponse(response.status, body, response.headers.get('Retry-After')) };
  }

  return {
    ok: true,
    data: {
      roomName: typeof body?.roomName === 'string' ? body.roomName : '',
      participantName: typeof body?.participantName === 'string' ? body.participantName : normalizeName(input.name),
    },
  };
}
