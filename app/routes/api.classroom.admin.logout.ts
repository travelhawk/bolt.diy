import { ADMIN_COOKIE, clearCookie } from '~/lib/.server/classroom/auth';
import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute } from '~/lib/.server/classroom/http';

/** POST /api/classroom/admin/logout -> clears cr_admin. */
export const action = classroomRoute(
  async ({ request }) => jsonOk({ ok: true }, { headers: { 'Set-Cookie': clearCookie(request, ADMIN_COOKIE) } }),
  { methods: ['POST'], admin: true },
);
