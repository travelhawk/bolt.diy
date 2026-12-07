import { requireParticipant } from '~/lib/.server/classroom/auth';
import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute } from '~/lib/.server/classroom/http';
import { getCurrentTaskId, getTasksMarker, listReleasedTasks } from '~/lib/.server/classroom/tasks';
import type { RoomTaskList } from '~/lib/classroom/types';

/*
 * Revalidate every time, never store in shared caches. The ETag carries the
 * room id, so a browser that switched rooms cannot get the other room's list.
 */
const CACHE = { 'Cache-Control': 'private, no-cache', Vary: 'Cookie' };

/**
 * GET /api/classroom/tasks[?since=<marker>] -> released tasks of the own room,
 * newest first (FR-17). With `since` equal to the current marker the answer is
 * just {changed: false, marker}. If-None-Match with the ETag gives a 304.
 */
export const loader = classroomRoute(
  async ({ request }) => {
    const { room } = requireParticipant(request);
    const marker = getTasksMarker(room.id);
    const etag = `"${marker}"`;
    const headers = { ...CACHE, ETag: etag };

    if (request.headers.get('if-none-match') === etag) {
      return new Response(null, { status: 304, headers });
    }

    if (new URL(request.url).searchParams.get('since') === marker) {
      const unchanged: RoomTaskList = { changed: false, marker };
      return jsonOk(unchanged, { headers });
    }

    const result: RoomTaskList = {
      changed: true,
      marker,
      tasks: listReleasedTasks(room.id),
      currentTaskId: getCurrentTaskId(room.id),
    };

    return jsonOk(result, { headers });
  },
  { methods: ['GET'] },
);
