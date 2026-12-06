import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute } from '~/lib/.server/classroom/http';
import { getClassroomMe } from '~/lib/.server/classroom/me';

/** GET /api/classroom/me -> participant | admin | anonymous. */
export const loader = classroomRoute(async ({ request }) => jsonOk(getClassroomMe(request)), { methods: ['GET'] });
