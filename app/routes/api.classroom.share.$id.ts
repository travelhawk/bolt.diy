import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute, requireParam } from '~/lib/.server/classroom/http';
import { requireShare } from '~/lib/.server/classroom/shares';

/** GET /api/classroom/share/:id -> public read-only snapshot (FR-11). 404 after delete or room deletion. */
export const loader = classroomRoute(
  async ({ params }) => {
    const { roomId: _roomId, ...share } = requireShare(requireParam(params, 'id'));
    return jsonOk(share);
  },
  { methods: ['GET'] },
);
