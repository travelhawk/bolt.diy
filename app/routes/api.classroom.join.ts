import { createParticipantCookie } from '~/lib/.server/classroom/auth';
import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute, getClientIp, readJsonObject } from '~/lib/.server/classroom/http';
import { joinRoom } from '~/lib/.server/classroom/rooms';

/** POST /api/classroom/join {slug, password, name} -> sets cr_part (FR-07). */
export const action = classroomRoute(
  async ({ request, context }) => {
    const body = await readJsonObject(request, 4 * 1024);

    const { room, participant } = await joinRoom({
      slug: body.slug,
      password: body.password,
      name: body.name,
      ip: getClientIp(context),
    });

    return jsonOk(
      { ok: true, roomName: room.name, roomSlug: room.slug, participantName: participant.name },
      {
        headers: { 'Set-Cookie': createParticipantCookie(request, { participantId: participant.id, roomId: room.id }) },
      },
    );
  },
  { methods: ['POST'] },
);
