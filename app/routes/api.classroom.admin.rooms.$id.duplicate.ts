import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute, getOrigin, readJsonObject, requireParam } from '~/lib/.server/classroom/http';
import { duplicateRoom, toAdminRoom, validateEndsAt } from '~/lib/.server/classroom/rooms';

/**
 * POST /api/classroom/admin/rooms/:id/duplicate [{name?, endsAt?}] -> new room with
 * new password and link, same settings, no data (FR-04).
 */
export const action = classroomRoute(
  async ({ request, params }) => {
    const hasBody = request.headers.get('content-length') !== '0' && request.body !== null;
    const body = hasBody ? await readJsonObject(request).catch(() => ({}) as Record<string, unknown>) : {};
    const overrides: { name?: string; endsAt?: number } = {};

    if (typeof body.name === 'string' && body.name.trim()) {
      overrides.name = body.name;
    }

    if (body.endsAt !== undefined && body.endsAt !== null && body.endsAt !== '') {
      overrides.endsAt = validateEndsAt(body.endsAt);
    }

    const { room } = duplicateRoom(requireParam(params, 'id'), overrides);

    return jsonOk({ room: toAdminRoom(room, { origin: getOrigin(request), includePassword: true }) }, { status: 201 });
  },
  { methods: ['POST'], admin: true },
);
