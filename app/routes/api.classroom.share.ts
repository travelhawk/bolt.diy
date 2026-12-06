import { requireParticipant } from '~/lib/.server/classroom/auth';
import { getClassroomConfig } from '~/lib/.server/classroom/config';
import { errors, jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute, getOrigin, readJsonObject } from '~/lib/.server/classroom/http';
import { consumeShare } from '~/lib/.server/classroom/ratelimit';
import { getRoomStatus } from '~/lib/.server/classroom/rooms';
import { createShare, shareUrl, tooLargeError } from '~/lib/.server/classroom/shares';

/** POST /api/classroom/share {title, files} -> {id, url} (FR-11). Only while the room is open. */
export const action = classroomRoute(
  async ({ request }) => {
    const { participant, room } = requireParticipant(request);

    if (getRoomStatus(room) === 'closed') {
      throw errors.roomClosed();
    }

    // Per-participant limit before reading the (up to ~20 MB) body; the room size cap is in createShare.
    consumeShare(participant.id);

    const { shareMaxBytes } = getClassroomConfig();

    /* JSON escaping can roughly double the wire size of text; the exact limit is checked on the parsed files. */
    const body = await readJsonObject(request, shareMaxBytes * 2 + 64 * 1024).catch((error: unknown) => {
      if ((error as { status?: unknown })?.status === 413) {
        throw tooLargeError(shareMaxBytes);
      }

      throw error;
    });

    const { id } = createShare({
      roomId: room.id,
      participantId: participant.id,
      title: body.title,
      files: body.files,
      maxBytes: shareMaxBytes,
    });

    return jsonOk({ id, url: shareUrl(id, getOrigin(request)) }, { status: 201 });
  },
  { methods: ['POST'] },
);
