import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import { requireAdmin } from './auth';
import { getClassroomConfig } from './config';
import { ClassroomError, errors, handleRouteError } from './errors';
import { readJsonBody } from '~/lib/.server/api/read-body';
import { withSecurity } from '~/lib/security';

/*
 * Shared plumbing for /api/classroom/* routes: origin check and security
 * headers via withSecurity (its IP rate limit is off: a class behind one NAT
 * would share it; classroom routes have their own limits), 404 when classroom
 * mode is off, and JSON errors.
 */

export type RouteArgs = ActionFunctionArgs | LoaderFunctionArgs;

export function classroomRoute(
  handler: (args: RouteArgs) => Promise<Response> | Response,
  options: { methods: string[]; admin?: boolean },
) {
  return withSecurity(
    async (args: RouteArgs) => {
      if (!getClassroomConfig(args.context?.cloudflare?.env).enabled) {
        return Response.json(
          { error: true, code: 'not_found', message: 'Not found', statusCode: 404 },
          { status: 404 },
        );
      }

      try {
        if (options.admin) {
          requireAdmin(args.request);
        }

        return await handler(args);
      } catch (error) {
        return handleRouteError(error, 'classroom_route_error');
      }
    },
    { rateLimit: false, allowedMethods: options.methods },
  );
}

/** Read a JSON object body (default limit 64 KB). */
export async function readJsonObject(request: Request, maxBytes = 64 * 1024): Promise<Record<string, unknown>> {
  const body = await readJsonBody<unknown>(request, { maxBytes });

  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw errors.invalidRequest();
  }

  return body as Record<string, unknown>;
}

/** Client IP as resolved by the server adapter (first X-Forwarded-For hop behind a trusted proxy). */
export function getClientIp(context: unknown): string | undefined {
  const address = (context as { clientAddress?: unknown } | undefined)?.clientAddress;
  return typeof address === 'string' && address ? address : undefined;
}

/** Public origin for links: PUBLIC_URL, else the request origin. */
export function getOrigin(request: Request): string {
  return getClassroomConfig().publicUrl ?? new URL(request.url).origin;
}

export function requireParam(params: Record<string, string | undefined>, name: string): string {
  const value = params[name];

  if (!value) {
    throw errors.invalidRequest();
  }

  return value;
}

export function methodNotAllowed(): ClassroomError {
  return new ClassroomError(405, 'method_not_allowed', 'Method not allowed');
}

/**
 * Read a raw binary body. Throws `tooLarge()` as soon as more than `maxBytes`
 * arrived (Content-Length is only a fast path, never trusted).
 */
export async function readBodyBytes(
  request: Request,
  maxBytes: number,
  tooLarge: () => ClassroomError = errors.tooLarge,
): Promise<Uint8Array> {
  const declared = Number(request.headers.get('content-length'));

  if (Number.isFinite(declared) && declared > maxBytes) {
    throw tooLarge();
  }

  if (!request.body) {
    return new Uint8Array();
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];

  let total = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      total += value.byteLength;

      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw tooLarge();
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);

  let offset = 0;

  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return bytes;
}
