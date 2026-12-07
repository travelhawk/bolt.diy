import type { MiddlewareFunction, RouterContextProvider } from 'react-router';
import { getAdminSession, getParticipantSession } from './auth';
import { isClassroomMode } from './config';
import { errors, toJsonResponse } from './errors';
import { logWarn } from './log';

/*
 * Central API gate for classroom mode (NFR-01). Runs as root middleware, so
 * every request passes it, resource routes under /api/* included.
 *
 * The decision uses the matched route pattern from app/routes.ts, not the raw
 * URL, so casing or percent-encoding tricks cannot slip past it.
 *
 * - deny:    routes that run server processes or expose server state -> 404
 * - public:  health, join, me, share view, admin login, cookie-clearing logout/leave
 * - session: every other /api/* route needs a participant or admin session -> 401
 * - page:    page routes are left to their own loaders
 *
 * With CLASSROOM_MODE=off the gate does nothing.
 */

export type ApiAccess = 'page' | 'deny' | 'public' | 'session';

/** Routes that must never be reachable on a public classroom server. */
const DENIED_PATTERNS = new Set([
  '/api/mcp-update-config', // spawns stdio MCP processes / connects to arbitrary URLs
  '/api/mcp-check', // re-connects the configured MCP servers
  '/api/update', // upstream self-update endpoint
  '/api/export-api-keys', // server provider keys
  '/api/git-info', // runs git commands on the server
  '/api/bug-report', // posts to GitHub with the operator token
]);

const DENIED_PREFIXES = ['/api/system/'];

/** Routes open without a session, with the methods they accept. */
const PUBLIC_PATTERNS: Record<string, readonly string[] | 'any'> = {
  '/api/health': 'any',
  '/api/classroom/join': 'any',
  '/api/classroom/me': 'any',
  '/api/classroom/share/:id': ['GET', 'HEAD'],
  '/api/classroom/admin/login': 'any',

  // Only clear a cookie; must work when the session is already invalid.
  '/api/classroom/leave': 'any',
  '/api/classroom/admin/logout': 'any',
};

function normalizePattern(pattern: string): string {
  const withSlash = pattern.startsWith('/') ? pattern : `/${pattern}`;
  return withSlash.replace(/\/{2,}/g, '/').replace(/(.)\/$/, '$1');
}

function decodedPathname(url: string): string {
  let pathname: string;

  try {
    pathname = new URL(url).pathname;
  } catch {
    return '/';
  }

  try {
    pathname = decodeURIComponent(pathname);
  } catch {
    // keep the raw path
  }

  return pathname.replace(/\/{2,}/g, '/').toLowerCase();
}

function isApiPath(path: string): boolean {
  return path === '/api' || path.startsWith('/api/');
}

/**
 * Access class for a request. `pattern` is the matched route pattern (e.g.
 * `/api/models/:provider`); `url` is only a fallback when no API route
 * matched (unknown /api/* paths need a session too).
 */
export function classifyApiRequest(pattern: string | undefined, method: string, url?: string): ApiAccess {
  const route = normalizePattern(pattern || '/');

  if (!isApiPath(route.toLowerCase())) {
    return url && route === '/' && isApiPath(decodedPathname(url)) ? 'session' : 'page';
  }

  if (DENIED_PATTERNS.has(route) || DENIED_PREFIXES.some((prefix) => route.startsWith(prefix))) {
    return 'deny';
  }

  const publicMethods = PUBLIC_PATTERNS[route];

  if (publicMethods === 'any' || publicMethods?.includes(method.toUpperCase())) {
    return 'public';
  }

  return 'session';
}

type GateArgs = {
  request: Request;
  pattern?: string;
  context?: Readonly<RouterContextProvider> | { cloudflare?: { env?: unknown } };
};

function envOf(context: GateArgs['context']): object | undefined {
  const env = (context as { cloudflare?: { env?: unknown } } | undefined)?.cloudflare?.env;
  return typeof env === 'object' && env !== null ? env : undefined;
}

function notFound(): Response {
  return Response.json(
    { error: true, code: 'not_found', message: 'Not found', statusCode: 404 },
    { status: 404, headers: { 'Cache-Control': 'no-store' } },
  );
}

/** Route-level fallback for denied routes: 404 in classroom mode, undefined otherwise. */
export function classroomDeniedRouteResponse(env?: unknown): Response | undefined {
  return isClassroomMode(typeof env === 'object' && env !== null ? env : undefined) ? notFound() : undefined;
}

function hasSession(request: Request): boolean {
  if (getAdminSession(request)) {
    return true;
  }

  try {
    return getParticipantSession(request) !== null;
  } catch {
    // Database not reachable: treat as no session rather than letting the request through.
    return false;
  }
}

/** The blocking response for this request, or undefined when it may pass. */
export function classroomApiGateResponse({ request, pattern, context }: GateArgs): Response | undefined {
  if (!isClassroomMode(envOf(context))) {
    return undefined;
  }

  const access = classifyApiRequest(pattern, request.method, request.url);

  if (access === 'deny') {
    logWarn('api_denied', { route: normalizePattern(pattern || '/') });
    return notFound();
  }

  if (access === 'session' && !hasSession(request)) {
    return toJsonResponse(errors.noSession());
  }

  return undefined;
}

/** Root middleware (exported from app/root.tsx). */
export const classroomApiGate: MiddlewareFunction<Response> = async (args, next) => {
  const blocked = classroomApiGateResponse(args);

  if (blocked) {
    return blocked;
  }

  return next();
};
