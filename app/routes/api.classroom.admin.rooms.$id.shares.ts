import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute, getOrigin, requireParam } from '~/lib/.server/classroom/http';
import { requireRoom } from '~/lib/.server/classroom/rooms';
import { listRoomShares, parseShareTaskFilter } from '~/lib/.server/classroom/shares';

/**
 * GET /api/classroom/admin/rooms/:id/shares[?task=<taskId>|none] -> gallery list (FR-13),
 * optionally only one task's shares or those without task (FR-17).
 */
export const loader = classroomRoute(
  async ({ request, params }) => {
    const room = requireRoom(requireParam(params, 'id'));
    const filter = parseShareTaskFilter(new URL(request.url).searchParams.get('task'));

    return jsonOk({ shares: listRoomShares(room.id, getOrigin(request), undefined, filter) });
  },
  { methods: ['GET'], admin: true },
);
