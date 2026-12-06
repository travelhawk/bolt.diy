import { PARTICIPANT_COOKIE, readCookie, verifyPayload } from '~/lib/.server/classroom/auth';
import { isClassroomMode } from '~/lib/.server/classroom/config';

/*
 * Rate-limit subject for withSecurity (NFR-04). A class shares one IP behind
 * its NAT, so in classroom mode requests with a valid participant cookie are
 * limited per participant instead of per IP. Only the cookie signature is
 * checked here (no database access); the routes re-check the session.
 */
export function getClassroomRateLimitSubject(request: Request): string | undefined {
  if (!isClassroomMode()) {
    return undefined;
  }

  try {
    const payload = verifyPayload<{ v?: unknown; pid?: unknown }>(readCookie(request, PARTICIPANT_COOKIE));

    return payload?.v === 1 && typeof payload.pid === 'string' ? `participant:${payload.pid}` : undefined;
  } catch {
    return undefined;
  }
}
