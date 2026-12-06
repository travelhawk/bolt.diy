import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute, getOrigin, requireParam } from '~/lib/.server/classroom/http';
import { requireRoom } from '~/lib/.server/classroom/rooms';
import { listRoomShares } from '~/lib/.server/classroom/shares';

/** GET /api/classroom/admin/rooms/:id/shares -> gallery list (FR-13). */
export const loader = classroomRoute(
  async ({ request, params }) => {
    const room = requireRoom(requireParam(params, 'id'));
    return jsonOk({ shares: listRoomShares(room.id, getOrigin(request)) });
  },
  { methods: ['GET'], admin: true },
);
