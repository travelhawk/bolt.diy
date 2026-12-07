import { clearCookie, PARTICIPANT_COOKIE } from '~/lib/.server/classroom/auth';
import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute } from '~/lib/.server/classroom/http';

/** POST /api/classroom/leave -> clears the participant cookie. */
export const action = classroomRoute(
  async ({ request }) => jsonOk({ ok: true }, { headers: { 'Set-Cookie': clearCookie(request, PARTICIPANT_COOKIE) } }),
  { methods: ['POST'] },
);
