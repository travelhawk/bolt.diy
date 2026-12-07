import { getAdminSession, getParticipantSession } from '~/lib/.server/classroom/auth';
import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute, requireParam } from '~/lib/.server/classroom/http';
import { requireShare } from '~/lib/.server/classroom/shares';

/**
 * GET /api/classroom/share/:id -> public read-only snapshot (FR-11). 404 after delete or room deletion.
 * The author's name is only for the leader and members of the same room (NFR-02); anonymous viewers get ''.
 */
export const loader = classroomRoute(
  async ({ request, params }) => {
    const { roomId, authorName, ...share } = requireShare(requireParam(params, 'id'));
    const showAuthor = Boolean(getAdminSession(request)) || getParticipantSession(request)?.room.id === roomId;

    return jsonOk({ ...share, authorName: showAuthor ? authorName : '' });
  },
  { methods: ['GET'] },
);
