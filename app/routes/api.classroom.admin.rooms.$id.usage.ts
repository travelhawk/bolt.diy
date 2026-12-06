import { getRoomUsage } from '~/lib/.server/classroom/budget';
import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute, requireParam } from '~/lib/.server/classroom/http';
import { requireRoom } from '~/lib/.server/classroom/rooms';
import type { RoomUsage } from '~/lib/classroom/types';

/** GET /api/classroom/admin/rooms/:id/usage -> room total and per person (FR-14). */
export const loader = classroomRoute(
  async ({ params }) => {
    const room = requireRoom(requireParam(params, 'id'));
    const usage: RoomUsage = getRoomUsage(room.id);

    return jsonOk(usage);
  },
  { methods: ['GET'], admin: true },
);
