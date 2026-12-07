import { getAdminSession, getParticipantSession } from '~/lib/.server/classroom/auth';
import { errors } from '~/lib/.server/classroom/errors';
import { classroomRoute, requireParam } from '~/lib/.server/classroom/http';
import { getTaskImageForViewer, taskErrors, type ImageViewer } from '~/lib/.server/classroom/tasks';

/**
 * GET /api/classroom/task-images/:id -> the image bytes (FR-17). Admins see
 * every image; participants only images of released tasks in their own room.
 * Anything else is a 404, so drafts cannot be probed. Never publicly cached.
 */
export const loader = classroomRoute(
  async ({ request, params }) => {
    let viewer: ImageViewer;

    if (getAdminSession(request)) {
      viewer = { admin: true };
    } else {
      const session = getParticipantSession(request);

      if (!session) {
        throw errors.noSession();
      }

      viewer = { admin: false, roomId: session.room.id };
    }

    const image = getTaskImageForViewer(requireParam(params, 'id'), viewer);

    if (!image) {
      throw taskErrors.imageNotFound();
    }

    const etag = `"${image.id}"`;

    const headers: Record<string, string> = {
      'Content-Type': image.mime,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-cache',
      'Content-Disposition': 'inline',
      'Cross-Origin-Resource-Policy': 'same-origin',
      ETag: etag,
      Vary: 'Cookie',
    };

    if (request.headers.get('if-none-match') === etag) {
      return new Response(null, { status: 304, headers });
    }

    return new Response(image.data as Uint8Array<ArrayBuffer>, {
      status: 200,
      headers: { ...headers, 'Content-Length': String(image.data.byteLength) },
    });
  },
  { methods: ['GET', 'HEAD'] },
);
