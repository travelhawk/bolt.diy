import { InvalidToolInputError, NoSuchToolError, ToolChoiceViolationError } from 'ai';
import { isClassroomMode } from '~/lib/.server/classroom/config';
import { ClassroomError, isClassroomError, toJsonResponse } from '~/lib/.server/classroom/errors';
import { logWarn } from '~/lib/.server/classroom/log';
import { t } from '~/lib/i18n/t';

/*
 * German errors of the AI path (DESIGN §4) and the mapping of backend
 * failures (gateway down, network, auth, 5xx, 429) to `ai_unavailable`.
 */

export function aiUnavailableError(): ClassroomError {
  return new ClassroomError(
    503,
    'ai_unavailable',
    t('The AI is not reachable right now. Please try again in a moment.'),
  );
}

export function modelNotAllowedError(): ClassroomError {
  return new ClassroomError(
    403,
    'model_not_allowed',
    t('This model is not enabled in your room. Please choose another model.'),
  );
}

export function modelRejectedError(): ClassroomError {
  return new ClassroomError(
    400,
    'model_rejected',
    t('This model cannot handle the request. Please choose another model or ask the leader.'),
  );
}

/** The chosen model cannot read images, but the message carries some (FR-17). */
export function modelNoImagesError(): ClassroomError {
  return new ClassroomError(
    400,
    'model_no_images',
    t('This model cannot read images. Please choose a model that reads images or remove the images.'),
  );
}

export function contextTooLongError(): ClassroomError {
  return new ClassroomError(
    400,
    'context_too_long',
    t('The chat is too long for this model. Please start a new chat.'),
  );
}

export function aiRateLimitedError(waitMs: number): ClassroomError {
  const seconds = Math.max(1, Math.ceil(waitMs / 1000));

  return new ClassroomError(
    429,
    'rate_limited',
    t('Too many requests. Please wait {seconds} s and try again.', { seconds }),
    {
      headers: { 'Retry-After': String(seconds) },
    },
  );
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}

function statusOf(error: unknown): number | undefined {
  const status = (error as { statusCode?: unknown } | null)?.statusCode;
  return typeof status === 'number' ? status : undefined;
}

/** The innermost useful error: RetryError.lastError, then cause. */
function unwrap(error: unknown): unknown {
  const lastError = (error as { lastError?: unknown } | null)?.lastError;
  return lastError ?? error;
}

export function isAbortLike(error: unknown): boolean {
  const name = (error as { name?: unknown } | null)?.name;
  return name === 'AbortError' || name === 'ResponseAborted';
}

const TOKEN_LIMIT = /context.{0,20}(length|window)|maximum context|too many tokens|token limit|prompt is too long/i;

// Tool errors keep the upstream hints: the agent loop uses them to retry.
function isToolError(error: unknown): boolean {
  return (
    InvalidToolInputError.isInstance(error) ||
    NoSuchToolError.isInstance(error) ||
    ToolChoiceViolationError.isInstance(error)
  );
}

/**
 * Map an error from the AI path to a ClassroomError. Returns undefined when
 * the upstream handling should apply (classroom mode off, aborts, tool errors).
 */
export function toClassroomAiError(error: unknown): ClassroomError | undefined {
  if (isClassroomError(error)) {
    return error;
  }

  if (!isClassroomMode() || isAbortLike(error) || isToolError(error)) {
    return undefined;
  }

  const inner = unwrap(error);
  const message = inner instanceof Error ? inner.message : String(inner);

  if (TOKEN_LIMIT.test(message)) {
    return contextTooLongError();
  }

  const status = statusOf(inner);

  /*
   * 400/422 from the backend: the model rejected the request itself (for
   * example a tool schema it cannot serve). Retrying does not help, so point
   * the participant to another model instead of "not reachable".
   */
  if (status === 400 || status === 422) {
    logWarn('ai_model_rejected', { type: errorName(inner), status });
    return modelRejectedError();
  }

  logWarn('ai_unavailable', { type: errorName(inner), status: status ?? 'none' });

  return aiUnavailableError();
}

/** Stream error text: the JSON error body, which the chat client already parses. */
export function toClassroomStreamErrorMessage(error: unknown): string | undefined {
  const mapped = toClassroomAiError(error);
  return mapped ? JSON.stringify(mapped.body) : undefined;
}

/** JSON error response for a classroom AI error, or undefined for upstream handling. */
export function toClassroomErrorResponse(error: unknown): Response | undefined {
  const mapped = toClassroomAiError(error);
  return mapped ? toJsonResponse(mapped) : undefined;
}
