import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import { isClassroomMode } from '~/lib/.server/classroom/config';
import { t } from '~/lib/i18n/t';

/*
 * Code-Raum: on a classroom server the proxy only talks to known git hosts,
 * so it cannot be used as an open proxy. isomorphic-git uses the smart HTTP
 * endpoints on these hosts (info/refs, git-upload-pack).
 */
export const CLASSROOM_GIT_HOSTS = new Set([
  'github.com',
  'codeload.github.com',
  'raw.githubusercontent.com',
  'gitlab.com',
]);

const MAX_REDIRECTS = 5;

// Allowed headers to forward to the target server
const ALLOW_HEADERS = [
  'accept-encoding',
  'accept-language',
  'accept',
  'access-control-allow-origin',
  'authorization',
  'cache-control',
  'connection',
  'content-length',
  'content-type',
  'dnt',
  'pragma',
  'range',
  'referer',
  'user-agent',
  'x-authorization',
  'x-http-method-override',
  'x-requested-with',
];

// Headers to expose from the target server's response
const EXPOSE_HEADERS = [
  'accept-ranges',
  'age',
  'cache-control',
  'content-length',
  'content-language',
  'content-type',
  'date',
  'etag',
  'expires',
  'last-modified',
  'pragma',
  'server',
  'transfer-encoding',
  'vary',
  'x-github-request-id',
  'x-redirected-url',
];

// Handle all HTTP methods
export async function action({ request, params, context }: ActionFunctionArgs) {
  return handleProxyRequest(request, params['*'], isClassroomMode(context?.cloudflare?.env));
}

export async function loader({ request, params, context }: LoaderFunctionArgs) {
  return handleProxyRequest(request, params['*'], isClassroomMode(context?.cloudflare?.env));
}

/** True when `url` is a plain https URL to an allowed git host (no credentials, no custom port). */
export function isAllowedGitUrl(url: string): boolean {
  try {
    const parsed = new URL(url);

    return (
      parsed.protocol === 'https:' &&
      parsed.username === '' &&
      parsed.password === '' &&
      parsed.port === '' &&
      CLASSROOM_GIT_HOSTS.has(parsed.hostname.toLowerCase())
    );
  } catch {
    return false;
  }
}

function hostNotAllowed() {
  return Response.json({ error: t('Only GitHub and GitLab repositories can be loaded here.') }, { status: 403 });
}

/** Follow redirects by hand so every hop stays on an allowed host (classroom mode). */
async function fetchAllowedHosts(targetURL: string, init: RequestInit & { duplex?: 'half' }) {
  const replayable = ['GET', 'HEAD'].includes(init.method ?? 'GET');

  let url = targetURL;
  let headers = new Headers(init.headers);

  for (let hop = 0; ; hop++) {
    const response = await fetch(url, { ...init, headers, redirect: 'manual' });
    const location = response.headers.get('location');

    // Not a redirect, or one we must not follow (streamed body, too many hops): hand it back.
    if (response.status < 300 || response.status >= 400 || !location || !replayable || hop >= MAX_REDIRECTS) {
      return { response, url, redirected: hop > 0 };
    }

    await response.body?.cancel();

    const next = new URL(location, url);

    if (!isAllowedGitUrl(next.toString())) {
      return { response: hostNotAllowed(), url, redirected: false };
    }

    if (next.host !== new URL(url).host) {
      headers = new Headers(headers);
      headers.delete('authorization');
      headers.delete('x-authorization');
      headers.set('Host', next.host);
    }

    url = next.toString();
  }
}

async function handleProxyRequest(request: Request, path: string | undefined, classroomMode = false) {
  try {
    if (!path) {
      return Response.json({ error: 'Invalid proxy URL format' }, { status: 400 });
    }

    // Handle CORS preflight request
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 200,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
          'Access-Control-Allow-Headers': ALLOW_HEADERS.join(', '),
          'Access-Control-Expose-Headers': EXPOSE_HEADERS.join(', '),
          'Access-Control-Max-Age': '86400',
        },
      });
    }

    // Extract domain and remaining path
    const parts = path.match(/([^\/]+)\/?(.*)/);

    if (!parts) {
      return Response.json({ error: 'Invalid path format' }, { status: 400 });
    }

    const domain = parts[1];
    const remainingPath = parts[2] || '';

    // Reconstruct the target URL with query parameters
    const url = new URL(request.url);
    const targetURL = `https://${domain}/${remainingPath}${url.search}`;

    if (classroomMode && !isAllowedGitUrl(targetURL)) {
      return hostNotAllowed();
    }

    // Log the host only: paths and query strings can carry tokens.
    console.log('Git proxy target host:', domain);

    // Filter and prepare headers
    const headers = new Headers();

    // Only forward allowed headers
    for (const header of ALLOW_HEADERS) {
      if (request.headers.has(header)) {
        headers.set(header, request.headers.get(header)!);
      }
    }

    // Set the host header
    headers.set('Host', domain);

    // Set Git user agent if not already present
    if (!headers.has('user-agent') || !headers.get('user-agent')?.startsWith('git/')) {
      headers.set('User-Agent', 'git/@isomorphic-git/cors-proxy');
    }

    // Never log the headers: they carry Authorization (user tokens) and cookies.

    /*
     * `duplex` is required by undici/Node when streaming a request body, but it is
     * absent from the Cloudflare `RequestInit` type, so widen it locally.
     */
    const fetchOptions: RequestInit & { duplex?: 'half' } = {
      method: request.method,
      headers,
      redirect: 'follow',
    };

    // Add body for non-GET/HEAD requests
    if (!['GET', 'HEAD'].includes(request.method)) {
      fetchOptions.body = request.body;
      fetchOptions.duplex = 'half';
    }

    // Forward the request to the target URL
    const proxied = classroomMode
      ? await fetchAllowedHosts(targetURL, fetchOptions)
      : { response: await fetch(targetURL, fetchOptions), url: '', redirected: false };

    const response = proxied.response;

    console.log('Response status:', response.status);

    // Create response headers
    const responseHeaders = new Headers();

    // Add CORS headers
    responseHeaders.set('Access-Control-Allow-Origin', '*');
    responseHeaders.set('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
    responseHeaders.set('Access-Control-Allow-Headers', ALLOW_HEADERS.join(', '));
    responseHeaders.set('Access-Control-Expose-Headers', EXPOSE_HEADERS.join(', '));

    // Copy exposed headers from the target response
    for (const header of EXPOSE_HEADERS) {
      // Skip content-length as we'll use the original response's content-length
      if (header === 'content-length') {
        continue;
      }

      if (response.headers.has(header)) {
        responseHeaders.set(header, response.headers.get(header)!);
      }
    }

    // If the response was redirected, add the x-redirected-url header
    if (proxied.redirected) {
      responseHeaders.set('x-redirected-url', proxied.url);
    } else if (response.redirected) {
      responseHeaders.set('x-redirected-url', response.url);
    }

    // Return the response with the target's body stream piped directly
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: responseHeaders,
    });
  } catch (error) {
    console.error('Proxy error:', error);
    return Response.json(
      {
        error: 'Proxy error',
        message: error instanceof Error ? error.message : 'Unknown error',
        url: path ? `https://${path}` : 'Invalid URL',
      },
      { status: 500 },
    );
  }
}
