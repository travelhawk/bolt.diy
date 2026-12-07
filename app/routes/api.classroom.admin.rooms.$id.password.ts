import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute, readJsonObject, requireParam } from '~/lib/.server/classroom/http';
import { setRoomPassword } from '~/lib/.server/classroom/rooms';

/** POST /api/classroom/admin/rooms/:id/password [{password}] -> set or regenerate the room password. */
export const action = classroomRoute(
  async ({ request, params }) => {
    const id = requireParam(params, 'id');
    const hasBody = request.headers.get('content-length') !== '0' && request.body !== null;
    const body = hasBody ? await readJsonObject(request, 4 * 1024).catch(() => ({}) as Record<string, unknown>) : {};
    const requested = typeof body.password === 'string' && body.password.trim() !== '' ? body.password : undefined;
    const password = setRoomPassword(id, requested);

    return jsonOk({ password });
  },
  { methods: ['POST'], admin: true },
);
