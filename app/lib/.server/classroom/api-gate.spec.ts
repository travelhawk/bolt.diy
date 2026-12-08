import { readFileSync } from 'node:fs';
import { createRequestHandler, RouterContextProvider, type ServerBuild } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { classifyApiRequest, classroomApiGate, type ApiAccess } from './api-gate';
import { ADMIN_COOKIE, createAdminCookie, createParticipantCookie, PARTICIPANT_COOKIE } from './auth';
import { createRoom, joinRoom } from './rooms';
import { roomInput, useClassroomTestEnv } from './test-helpers';
import routes from '~/routes';

/*
 * The gate runs as root middleware. These tests drive a real React Router
 * request handler with the route table from app/routes.ts (stub modules), so
 * they prove the middleware also runs for resource routes under /api/*.
 */

type RouteEntry = { file: string; path?: string; index?: boolean; children?: RouteEntry[] };

const reached = vi.fn<(file: string) => void>();

function flatten(entries: RouteEntry[], parentId: string, out: ServerBuild['routes']) {
  for (const entry of entries) {
    const isPage = entry.file.endsWith('.tsx');

    const handler = async () => {
      reached(entry.file);
      return Response.json({ reached: entry.file });
    };

    out[entry.file] = {
      id: entry.file,
      parentId,
      path: entry.path,
      index: entry.index,
      module: (isPage ? { default: () => null, loader: handler } : { loader: handler, action: handler }) as never,
    };

    if (entry.children) {
      flatten(entry.children, entry.file, out);
    }
  }

  return out;
}

const build = {
  routes: flatten(routes as RouteEntry[], 'root', {
    root: { id: 'root', path: '', module: { default: () => null, middleware: [classroomApiGate] } as never },
  }),
  entry: { module: { default: () => new Response('document') } as never },
  assets: { entry: { module: '', imports: [] }, routes: {}, url: '', version: 'test' } as never,
  future: {} as never,
  ssr: true,
  basename: '/',
  publicPath: '/',
  assetsBuildDirectory: 'build/client',
  isSpaMode: false,
  prerender: [],
  routeDiscovery: { mode: 'initial', manifestPath: '/__manifest' },
} as unknown as ServerBuild;

const handler = createRequestHandler(build, 'test');

async function call(path: string, init: { method?: string; cookie?: string } = {}) {
  const context = Object.assign(new RouterContextProvider(), { cloudflare: {}, clientAddress: '127.0.0.1' });

  const response = await handler(
    new Request(`http://localhost${path}`, {
      method: init.method ?? 'GET',
      headers: init.cookie ? { cookie: init.cookie } : undefined,
    }),
    context,
  );

  const text = await response.text();

  let body: any = text;

  try {
    body = JSON.parse(text);
  } catch {
    // not JSON
  }

  return { status: response.status, body };
}

function cookieValue(setCookie: string) {
  return setCookie.split(';')[0];
}

async function participantCookie() {
  const { room, password } = createRoom(roomInput());
  const { participant } = await joinRoom({ slug: room.slug, password, name: 'Anna' });
  const request = new Request('http://localhost/');

  return cookieValue(createParticipantCookie(request, { participantId: participant.id, roomId: room.id }));
}

const EXPECTED: Record<string, ApiAccess> = {
  '/api/bug-report': 'deny',
  '/api/chat': 'session',
  '/api/check-env-key': 'session',
  '/api/configured-providers': 'session',
  '/api/enhancer': 'session',
  '/api/export-api-keys': 'deny',
  '/api/git-info': 'deny',
  '/api/git-proxy/*': 'session',
  '/api/github-branches': 'session',
  '/api/github-stats': 'session',
  '/api/github-template': 'session',
  '/api/github-user': 'session',
  '/api/gitlab-branches': 'session',
  '/api/gitlab-projects': 'session',
  '/api/health': 'public',
  '/api/llmcall': 'session',
  '/api/mcp-check': 'deny',
  '/api/mcp-update-config': 'deny',
  '/api/models': 'session',
  '/api/models/:provider': 'session',
  '/api/netlify-deploy': 'session',
  '/api/netlify-user': 'session',
  '/api/supabase': 'session',
  '/api/supabase/query': 'session',
  '/api/supabase/variables': 'session',
  '/api/system/diagnostics': 'deny',
  '/api/system/disk-info': 'deny',
  '/api/system/git-info': 'deny',
  '/api/update': 'deny',
  '/api/vercel-deploy': 'session',
  '/api/vercel-user': 'session',
  '/api/web-search': 'session',
  '/api/classroom/join': 'public',
  '/api/classroom/leave': 'public',
  '/api/classroom/me': 'public',
  '/api/classroom/share': 'session',
  '/api/classroom/share/:id': 'public',
  '/api/classroom/tasks': 'session',
  '/api/classroom/task-images/:id': 'session',
  '/api/classroom/tasks/:id/template': 'session',
  '/api/classroom/admin/login': 'public',
  '/api/classroom/admin/logout': 'public',
};

function allPaths(entries: RouteEntry[]): string[] {
  return entries.flatMap((entry) => [...(entry.path ? [entry.path] : []), ...allPaths(entry.children ?? [])]);
}

describe('classifyApiRequest', () => {
  it('has a decision for every /api route in app/routes.ts', () => {
    for (const path of allPaths(routes as RouteEntry[]).filter((value) => value.startsWith('/api/'))) {
      const expected = EXPECTED[path] ?? (path.startsWith('/api/classroom/admin/') ? 'session' : undefined);

      expect(expected, `missing decision for ${path}`).toBeDefined();
      expect(classifyApiRequest(path, 'GET'), path).toBe(expected);
    }
  });

  it('only opens the share view for reads', () => {
    expect(classifyApiRequest('/api/classroom/share/:id', 'GET')).toBe('public');
    expect(classifyApiRequest('/api/classroom/share/:id', 'DELETE')).toBe('session');
  });

  it('leaves pages alone and requires a session for unknown /api paths', () => {
    expect(classifyApiRequest('/r/:slug', 'GET')).toBe('page');
    expect(classifyApiRequest('/', 'GET', 'http://localhost/')).toBe('page');
    expect(classifyApiRequest('/', 'GET', 'http://localhost/API/unknown')).toBe('session');
  });
});

describe('root middleware gate (classroom mode)', () => {
  useClassroomTestEnv();

  it('runs for resource routes and denies MCP config without calling the route', async () => {
    reached.mockClear();

    const response = await call('/api/mcp-update-config', { method: 'POST' });

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('not_found');
    expect(reached).not.toHaveBeenCalled();
  });

  it('denies process and server-state routes even for admins', async () => {
    const admin = cookieValue(createAdminCookie(new Request('http://localhost/')));

    for (const path of ['/api/mcp-check', '/api/system/diagnostics', '/api/update', '/api/git-info']) {
      expect((await call(path, { cookie: admin })).status, path).toBe(404);
    }
  });

  it('cannot be bypassed with casing, encoding or trailing slashes', async () => {
    reached.mockClear();

    for (const path of ['/API/MCP-Update-Config', '/api/mcp%2Dupdate-config', '/api/mcp-update-config/']) {
      expect((await call(path, { method: 'POST' })).status, path).toBe(404);
    }

    expect(reached).not.toHaveBeenCalledWith('routes/api.mcp-update-config.ts');
  });

  it('answers 401 in German without a session and lets sessions through', async () => {
    const anonymous = await call('/api/models');

    expect(anonymous.status).toBe(401);
    expect(anonymous.body).toMatchObject({ code: 'no_session', message: 'Bitte tritt zuerst einem Raum bei.' });

    const participant = await call('/api/models', { cookie: await participantCookie() });
    expect(participant.status).toBe(200);
    expect(participant.body.reached).toBe('routes/api.models.ts');

    const admin = await call('/api/git-proxy/github.com/a/b.git/info/refs', {
      cookie: cookieValue(createAdminCookie(new Request('http://localhost/'))),
    });
    expect(admin.status).toBe(200);
  });

  it('rejects forged or foreign cookies', async () => {
    const forged = await call('/api/chat', {
      method: 'POST',
      cookie: `${PARTICIPANT_COOKIE}=abc.def; ${ADMIN_COOKIE}=abc.def`,
    });

    expect(forged.status).toBe(401);
  });

  it('keeps public routes and pages open', async () => {
    expect((await call('/api/health')).status).toBe(200);
    expect((await call('/api/classroom/me')).status).toBe(200);
    expect((await call('/api/classroom/share/abcdefghijklmnop')).status).toBe(200);
    expect((await call('/api/classroom/join', { method: 'POST' })).status).toBe(200);
    expect((await call('/api/classroom/admin/login', { method: 'POST' })).status).toBe(200);
    expect((await call('/api/classroom/share', { method: 'POST' })).status).toBe(401);
  });
});

describe('root middleware gate (classroom mode off)', () => {
  it('lets everything through', async () => {
    vi.stubEnv('CLASSROOM_MODE', 'off');
    reached.mockClear();

    try {
      expect((await call('/api/mcp-check')).status).toBe(200);
      expect((await call('/api/models')).status).toBe(200);
      expect(reached).toHaveBeenCalledWith('routes/api.mcp-check.ts');

      // The bypass variants really match the route, so the 404s above come from the gate.
      for (const path of ['/API/MCP-Update-Config', '/api/mcp%2Dupdate-config', '/api/mcp-update-config/']) {
        expect((await call(path, { method: 'POST' })).body.reached, path).toBe('routes/api.mcp-update-config.ts');
      }
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('app/root.tsx', () => {
  it('exports the gate as root middleware', () => {
    const source = readFileSync(new URL('../../../root.tsx', import.meta.url), 'utf8');

    expect(source).toMatch(/export const middleware = \[classroomApiGate\];/);
    expect(source).toMatch(/import \{ classroomApiGate \} from '\.\/lib\/\.server\/classroom\/api-gate';/);
  });
});
