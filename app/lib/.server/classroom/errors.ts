import { logError } from './log';
import type { ClassroomErrorBody } from '~/lib/classroom/types';
import { t } from '~/lib/i18n/t';

/**
 * An expected, user-facing failure. `message` is already translated.
 *
 * The `status` + `body` shape lets `withSecurity` pass it through unchanged
 * when a route throws it.
 */
export class ClassroomError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly field?: string;
  readonly headers?: Record<string, string>;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    options: { field?: string; headers?: Record<string, string> } = {},
  ) {
    super(message);
    this.name = 'ClassroomError';
    this.statusCode = statusCode;
    this.code = code;
    this.field = options.field;
    this.headers = options.headers;
  }

  get status() {
    return this.statusCode;
  }

  get body(): ClassroomErrorBody {
    return {
      error: true,
      code: this.code,
      message: this.message,
      statusCode: this.statusCode,
      ...(this.field ? { field: this.field } : {}),
    };
  }
}

export function isClassroomError(error: unknown): error is ClassroomError {
  return error instanceof ClassroomError;
}

const NO_STORE = { 'Cache-Control': 'no-store' };

export function toJsonResponse(error: ClassroomError): Response {
  return Response.json(error.body, {
    status: error.statusCode,
    headers: { ...NO_STORE, ...error.headers },
  });
}

export function jsonOk(data: unknown, init: { status?: number; headers?: HeadersInit } = {}): Response {
  const headers = new Headers(init.headers);

  if (!headers.has('Cache-Control')) {
    headers.set('Cache-Control', 'no-store');
  }

  return Response.json(data, { status: init.status ?? 200, headers });
}

export const errors = {
  invalidRequest: () =>
    new ClassroomError(400, 'invalid_request', t('The request is invalid. Please reload the page and try again.')),
  tooLarge: () => new ClassroomError(413, 'too_large', t('The request is too large.')),
  noSession: () => new ClassroomError(401, 'no_session', t('Please join a room first.')),
  noAdminSession: () => new ClassroomError(401, 'no_admin_session', t('Please sign in as admin.')),
  roomNotFound: (publicLink = false) =>
    new ClassroomError(
      404,
      'room_not_found',
      publicLink ? t('Room not found. Please check the link.') : t('Room not found.'),
    ),
  roomClosed: () => new ClassroomError(403, 'room_closed', t('This room is closed. Ask the leader for a new link.')),
  shareNotFound: () => new ClassroomError(404, 'not_found', t('Shared project not found.')),
  internal: () => new ClassroomError(500, 'internal_error', t('Something went wrong. Please try again.')),
};

/** Map read-body errors (PayloadTooLargeError, ValidationError, ...) to ClassroomErrors. */
function fromApiError(error: unknown): ClassroomError | undefined {
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }

  if (!(error instanceof Error) || !('body' in error)) {
    return undefined;
  }

  const status = (error as { status?: unknown }).status;

  if (typeof status !== 'number') {
    return undefined;
  }

  if (status === 413) {
    return errors.tooLarge();
  }

  if (status === 400 || status === 408 || status === 415) {
    return errors.invalidRequest();
  }

  if (status === 499) {
    return new ClassroomError(499, 'aborted', t('Something went wrong. Please try again.'));
  }

  return undefined;
}

/**
 * Convert anything a classroom route throws into a JSON response. Responses
 * (redirects) pass through; unexpected errors become a generic German 500
 * without details.
 */
export function handleRouteError(error: unknown, event = 'route_error'): Response {
  if (error instanceof Response) {
    return error;
  }

  if (error instanceof ClassroomError) {
    return toJsonResponse(error);
  }

  const mapped = fromApiError(error);

  if (mapped) {
    return toJsonResponse(mapped);
  }

  logError(event, error);

  return toJsonResponse(errors.internal());
}
