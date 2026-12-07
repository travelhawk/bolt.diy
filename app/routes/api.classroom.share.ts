import { requireParticipant } from '~/lib/.server/classroom/auth';
import { getClassroomConfig } from '~/lib/.server/classroom/config';
import { errors, jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute, getOrigin, readJsonObject } from '~/lib/.server/classroom/http';
import { consumeShare } from '~/lib/.server/classroom/ratelimit';
import { getRoomStatus } from '~/lib/.server/classroom/rooms';
import { createShare, shareUrl, tooLargeError } from '~/lib/.server/classroom/shares';

/**
 * POST /api/classroom/share {title, files, taskId?} -> {id, url, taskId} (FR-11, FR-17). Only while the room is open.
 * A taskId that is not a task of the participant's room (deleted meanwhile, foreign, malformed) is stored as
 * "without task" instead of failing the share; the response says what was stored.
 */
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

    const { id, taskId } = createShare({
      roomId: room.id,
      participantId: participant.id,
      title: body.title,
      files: body.files,
      maxBytes: shareMaxBytes,
      taskId: body.taskId,
    });

    return jsonOk({ id, url: shareUrl(id, getOrigin(request)), taskId }, { status: 201 });
  },
  { methods: ['POST'] },
);
