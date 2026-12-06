import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute, getOrigin, requireParam } from '~/lib/.server/classroom/http';
import { closeRoom, toAdminRoom } from '~/lib/.server/classroom/rooms';

/** POST /api/classroom/admin/rooms/:id/close -> close now (FR-05). */
export const action = classroomRoute(
  async ({ request, params }) => {
    const room = closeRoom(requireParam(params, 'id'));
    return jsonOk({ room: toAdminRoom(room, { origin: getOrigin(request), includePassword: true }) });
  },
  { methods: ['POST'], admin: true },
);
