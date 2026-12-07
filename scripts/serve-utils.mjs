/**
 * Pure helpers for scripts/serve.mjs (kept separate so they can be unit tested
 * without a server build).
 */
import { isAbsolute, join, normalize, relative } from 'node:path';

export const DEFAULT_BODY_LIMIT = 15 * 1024 * 1024;

/** Env flag: on unless 0/off/false/no. */
export function envFlag(value, fallback = true) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return fallback;
  }

  return !['0', 'off', 'false', 'no'].includes(String(value).trim().toLowerCase());
}

/**
 * Chat requests may carry up to 3 task images of 3 MB as data URLs (~12 MB,
 * FR-17) next to the chat history. Matches the app's own chat limit
 * (REQUEST_LIMITS.MAX_CHAT_BODY_BYTES); only /api/chat gets it.
 */
export const CHAT_BODY_LIMIT = 16 * 1024 * 1024;

/** Body limit: 15 MB, or enough for a shared project of SHARE_MAX_BYTES (JSON overhead). */
export function bodyLimit(env = process.env) {
  const share = Number(env.SHARE_MAX_BYTES);
  const shareLimit = Number.isFinite(share) && share > 0 ? share * 2 + 64 * 1024 : 0;

  return Math.max(DEFAULT_BODY_LIMIT, shareLimit);
}

/** Body limit for one request path: the chat endpoint gets CHAT_BODY_LIMIT, everything else `base`. */
export function bodyLimitFor(url, base) {
  let pathname = '';

  try {
    pathname = new URL(url ?? '/', 'http://localhost').pathname.replace(/\/+$/, '');
  } catch {
    return base;
  }

  return pathname === '/api/chat' ? Math.max(base, CHAT_BODY_LIMIT) : base;
}

function firstHeader(value) {
  const text = Array.isArray(value) ? value[0] : value;
  return typeof text === 'string' ? text.split(',')[0].trim() : '';
}

const HOST_PATTERN = /^(?:[a-z0-9-]+(?:\.[a-z0-9-]+)*|\[[0-9a-f:.]+\])(?::\d{1,5})?$/i;

/**
 * Resolve protocol, host and client IP for a request. Forwarded headers are
 * only honoured when `trustProxy` is set (a reverse proxy in front).
 *
 * The client IP is the last X-Forwarded-For hop: the one our own proxy
 * appended. Earlier hops are client-controlled.
 */
export function resolveForwarded(headers, socketAddress, trustProxy) {
  let proto = 'http';
  let host = firstHeader(headers.host);
  let clientAddress = socketAddress || '';

  if (trustProxy) {
    const forwardedProto = firstHeader(headers['x-forwarded-proto']).toLowerCase();

    if (forwardedProto === 'https' || forwardedProto === 'http') {
      proto = forwardedProto;
    }

    const forwardedHost = firstHeader(headers['x-forwarded-host']);

    if (forwardedHost) {
      host = forwardedHost;
    }

    const forwardedFor = Array.isArray(headers['x-forwarded-for'])
      ? headers['x-forwarded-for'].join(',')
      : headers['x-forwarded-for'];

    if (typeof forwardedFor === 'string' && forwardedFor.trim()) {
      const hops = forwardedFor
        .split(',')
        .map((hop) => hop.trim())
        .filter(Boolean);

      if (hops.length > 0) {
        clientAddress = hops[hops.length - 1];
      }
    } else if (typeof headers['x-real-ip'] === 'string' && headers['x-real-ip'].trim()) {
      clientAddress = headers['x-real-ip'].trim();
    }
  }

  if (!HOST_PATTERN.test(host)) {
    host = 'localhost';
  }

  if (clientAddress.startsWith('::ffff:') && clientAddress.includes('.')) {
    clientAddress = clientAddress.slice(7);
  }

  return { proto, host, clientAddress };
}

/**
 * Map a URL path to a file under `clientDir`, or undefined when it is not a
 * safe static path (traversal, bad encoding).
 */
export function resolveAssetPath(clientDir, url) {
  let pathname;

  try {
    pathname = decodeURIComponent(new URL(url, 'http://localhost').pathname);
  } catch {
    return undefined;
  }

  if (pathname.includes('\0')) {
    return undefined;
  }

  const filePath = normalize(join(clientDir, pathname));
  const rel = relative(clientDir, filePath);

  if (!rel || rel.startsWith('..') || isAbsolute(rel)) {
    return undefined;
  }

  return filePath;
}

/** Headers for a static asset: cross-origin isolation for WebContainer workers, caching for hashed files. */
export function assetHeaders(type, pathname) {
  /** @type {Record<string, string>} */
  const headers = {
    'content-type': type,
    'cross-origin-embedder-policy': 'credentialless',
    'cross-origin-resource-policy': 'same-origin',
    'x-content-type-options': 'nosniff',
  };

  if (pathname.startsWith('/assets/')) {
    headers['cache-control'] = 'public, max-age=31536000, immutable';
  }

  return headers;
}

/** Convert a fetch Headers object into Node headers, keeping every Set-Cookie. */
export function toNodeHeaders(headers) {
  const result = {};

  for (const [key, value] of headers) {
    if (key.toLowerCase() === 'set-cookie') {
      continue;
    }

    result[key] = value;
  }

  const cookies = typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : [];

  if (cookies.length > 0) {
    result['set-cookie'] = cookies;
  }

  return result;
}

export class PayloadTooLarge extends Error {
  constructor(limit) {
    super(`Request body exceeds ${limit} bytes`);
    this.name = 'PayloadTooLarge';
    this.status = 413;
  }
}

/** Async iterator over a Node stream that throws once more than `limit` bytes arrived. */
export async function* limitBody(stream, limit) {
  let total = 0;

  for await (const chunk of stream) {
    total += chunk.length;

    if (total > limit) {
      throw new PayloadTooLarge(limit);
    }

    yield chunk;
  }
}
