import { createParticipantCookie } from '~/lib/.server/classroom/auth';
import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute, requireParam } from '~/lib/.server/classroom/http';
import { joinAsLeader } from '~/lib/.server/classroom/rooms';

/** POST /api/classroom/admin/rooms/:id/join -> admin joins the room as participant "Leitung" (no password). */
export const action = classroomRoute(
  async ({ request, params }) => {
    const { room, participant } = joinAsLeader(requireParam(params, 'id'));

    return jsonOk(
      { ok: true, roomName: room.name, roomSlug: room.slug, participantName: participant.name },
      {
        headers: { 'Set-Cookie': createParticipantCookie(request, { participantId: participant.id, roomId: room.id }) },
      },
    );
  },
  { methods: ['POST'], admin: true },
);
