import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createStaticHandler, matchRoutes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import * as adminPage from './classroom.admin';
import * as adminLoginPage from './classroom.admin.login';
import * as adminRoomPage from './classroom.admin.rooms.$id';
import * as adminBeamerPage from './classroom.admin.rooms.$id.beamer';
import * as adminNewRoomPage from './classroom.admin.rooms.new';
import { createAdminCookie } from '~/lib/.server/classroom/auth';
import { useClassroomTestEnv } from '~/lib/.server/classroom/test-helpers';
import routes from '~/routes';

const PAGES: Record<string, { loader: (args: any) => unknown }> = {
  'routes/classroom.admin.login.tsx': adminLoginPage,
  'routes/classroom.admin.tsx': adminPage,
  'routes/classroom.admin.rooms.new.tsx': adminNewRoomPage,
  'routes/classroom.admin.rooms.$id.tsx': adminRoomPage,
  'routes/classroom.admin.rooms.$id.beamer.tsx': adminBeamerPage,
};

const EXPECTED_PATHS: Record<string, string> = {
  'routes/classroom.admin.login.tsx': '/admin/login',
  'routes/classroom.admin.tsx': '/admin',
  'routes/classroom.admin.rooms.new.tsx': '/admin/rooms/new',
  'routes/classroom.admin.rooms.$id.tsx': '/admin/rooms/:id',
  'routes/classroom.admin.rooms.$id.beamer.tsx': '/admin/rooms/:id/beamer',
};

const manifest = routes.filter((route) => route.file in PAGES);
const appDir = fileURLToPath(new URL('../', import.meta.url));

const { query } = createStaticHandler(
  manifest.map((route) => ({ id: route.file, path: route.path, loader: PAGES[route.file].loader as never })),
);

function request(path: string, cookie?: string) {
  return new Request(`http://localhost${path}`, { headers: cookie ? { Cookie: cookie } : {} });
}

function adminCookie() {
  return createAdminCookie(request('/admin')).split(';')[0];
}

async function load(path: string, cookie?: string) {
  const result = await query(request(path, cookie));

  if (result instanceof Response) {
    return { status: result.status, location: result.headers.get('Location') };
  }

  return { status: result.statusCode, data: result.loaderData, errors: result.errors };
}

describe('admin page routes', () => {
  useClassroomTestEnv();

  it('registers every admin page with an existing route file', () => {
    expect(Object.fromEntries(manifest.map((route) => [route.file, route.path]))).toEqual(EXPECTED_PATHS);

    for (const route of manifest) {
      expect(existsSync(`${appDir}${route.file}`), route.file).toBe(true);
    }
  });

  it('matches /admin/rooms/new before /admin/rooms/:id', () => {
    const matches = matchRoutes(
      manifest.map((route) => ({ id: route.file, path: route.path })),
      '/admin/rooms/new',
    );

    expect(matches?.at(-1)?.route.id).toBe('routes/classroom.admin.rooms.new.tsx');
    expect(
      matchRoutes(
        manifest.map((route) => ({ id: route.file, path: route.path })),
        '/admin/rooms/abc/beamer',
      )?.at(-1)?.params,
    ).toEqual({ id: 'abc' });
  });

  it.each(['/admin', '/admin/rooms/new', '/admin/rooms/abc', '/admin/rooms/abc/beamer'])(
    'redirects %s to /admin/login without an admin session',
    async (path) => {
      expect(await load(path)).toEqual({ status: 302, location: '/admin/login' });
    },
  );

  it('renders admin pages with an admin session', async () => {
    const cookie = adminCookie();

    for (const path of ['/admin', '/admin/rooms/new', '/admin/rooms/abc', '/admin/rooms/abc/beamer']) {
      const result = await load(path, cookie);
      expect(result.status, path).toBe(200);
      expect(result.errors, path).toBeNull();
    }
  });

  it('rejects a forged admin cookie', async () => {
    expect(await load('/admin', 'cr_admin=forged.value')).toEqual({ status: 302, location: '/admin/login' });
  });

  it('shows the login page and sends signed-in admins to /admin', async () => {
    const anonymous = await load('/admin/login');
    expect(anonymous.status).toBe(200);
    expect(anonymous.data).toEqual({ 'routes/classroom.admin.login.tsx': { enabled: true } });

    expect(await load('/admin/login', adminCookie())).toEqual({ status: 302, location: '/admin' });
  });

  it('tells the login page when ADMIN_PASSWORD is missing', async () => {
    vi.stubEnv('ADMIN_PASSWORD', '');

    const result = await load('/admin/login');
    expect(result.data).toEqual({ 'routes/classroom.admin.login.tsx': { enabled: false } });
  });

  it('returns 404 for all admin pages when classroom mode is off', async () => {
    vi.stubEnv('CLASSROOM_MODE', 'off');

    for (const path of ['/admin/login', '/admin', '/admin/rooms/new', '/admin/rooms/abc', '/admin/rooms/abc/beamer']) {
      expect((await load(path)).status, path).toBe(404);
    }
  });
});
