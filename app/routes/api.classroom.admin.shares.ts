import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute, getOrigin } from '~/lib/.server/classroom/http';
import { listAllShares } from '~/lib/.server/classroom/shares';

/** GET /api/classroom/admin/shares -> {shares} of all rooms, newest first (template picker, FR-19). */
export const loader = classroomRoute(async ({ request }) => jsonOk({ shares: listAllShares(getOrigin(request)) }), {
  methods: ['GET'],
  admin: true,
});
