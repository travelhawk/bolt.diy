import { errors, jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute, requireParam } from '~/lib/.server/classroom/http';
import { deleteShare } from '~/lib/.server/classroom/shares';

/** DELETE /api/classroom/admin/shares/:id -> link returns 404 afterwards (FR-13). */
export const action = classroomRoute(
  async ({ params }) => {
    if (!deleteShare(requireParam(params, 'id'))) {
      throw errors.shareNotFound();
    }

    return jsonOk({ ok: true });
  },
  { methods: ['DELETE'], admin: true },
);
