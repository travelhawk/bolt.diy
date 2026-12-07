import { checkAdminPassword, createAdminCookie, isAdminLoginEnabled } from '~/lib/.server/classroom/auth';
import { ClassroomError, jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute, getClientIp, readJsonObject } from '~/lib/.server/classroom/http';
import { logEvent, logWarn } from '~/lib/.server/classroom/log';
import { assertAdminLoginClientAllowed, recordAdminLoginFailure } from '~/lib/.server/classroom/ratelimit';
import { t } from '~/lib/i18n/t';

/** POST /api/classroom/admin/login {password} -> sets cr_admin (FR-03). */
export const action = classroomRoute(
  async ({ request, context }) => {
    if (!isAdminLoginEnabled()) {
      throw new ClassroomError(503, 'admin_disabled', t('Admin login is disabled. Set ADMIN_PASSWORD on the server.'));
    }

    const ip = getClientIp(context);
    const body = await readJsonObject(request, 4 * 1024);
    const password = typeof body.password === 'string' ? body.password : '';

    /*
     * A client over its own failure limit gets 429 without a password check.
     * The global failure bucket never blocks a correct password.
     */
    assertAdminLoginClientAllowed(ip);

    if (!password || !checkAdminPassword(password)) {
      logWarn('admin_login_failed');
      recordAdminLoginFailure(ip);
      throw new ClassroomError(401, 'wrong_password', t('Wrong admin password. Please try again.'), {
        field: 'password',
      });
    }

    logEvent('admin_login');

    return jsonOk({ ok: true }, { headers: { 'Set-Cookie': createAdminCookie(request) } });
  },
  { methods: ['POST'] },
);
