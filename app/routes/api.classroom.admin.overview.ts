import { getGlobalBudget, monthKey } from '~/lib/.server/classroom/budget';
import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute, getOrigin } from '~/lib/.server/classroom/http';
import { listRooms, toAdminRoom } from '~/lib/.server/classroom/rooms';
import type { AdminOverview } from '~/lib/classroom/types';

/** GET /api/classroom/admin/overview -> month spend vs. budget and all rooms (FR-09, FR-14). */
export const loader = classroomRoute(
  async ({ request }) => {
    const now = Date.now();
    const origin = getOrigin(request);
    const global = getGlobalBudget(now);

    const overview: AdminOverview = {
      month: monthKey(now),
      global: { ...global, blocked: global.remaining <= 0 },
      rooms: listRooms().map((room) => toAdminRoom(room, { origin, now })),
    };

    return jsonOk(overview);
  },
  { methods: ['GET'], admin: true },
);
