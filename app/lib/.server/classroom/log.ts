/*
 * Structured server log for Code-Raum (NFR-06).
 *
 * Format: `[classroom] <event> key=value ...`. Fields whose name hints at a
 * secret or user content (password, key, secret, token, cookie, prompt,
 * message content) are dropped, never printed.
 */

const FORBIDDEN_FIELD = /pass|secret|key|token|cookie|prompt|content|authorization/i;

export type LogFields = Record<string, string | number | boolean | null | undefined>;

function formatValue(value: string | number | boolean | null): string {
  const text = String(value);

  if (/^[\w.:/@+-]*$/.test(text) && text.length > 0) {
    return text;
  }

  return JSON.stringify(text.length > 200 ? `${text.slice(0, 200)}…` : text);
}

export function formatLogLine(event: string, fields: LogFields = {}): string {
  const parts = [`[classroom] ${event}`];

  for (const [name, value] of Object.entries(fields)) {
    if (value === undefined || FORBIDDEN_FIELD.test(name)) {
      continue;
    }

    parts.push(`${name}=${formatValue(value)}`);
  }

  return parts.join(' ');
}

export function logEvent(event: string, fields?: LogFields) {
  console.log(formatLogLine(event, fields));
}

export function logWarn(event: string, fields?: LogFields) {
  console.warn(formatLogLine(event, fields));
}

/** Log an unexpected error by type and message only (no stack, no request data). */
export function logError(event: string, error: unknown, fields?: LogFields) {
  const errorName = error instanceof Error ? error.name : typeof error;

  console.error(formatLogLine(event, { ...fields, error: errorName }));
}
