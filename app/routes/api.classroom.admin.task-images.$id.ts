import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute, requireParam } from '~/lib/.server/classroom/http';
import { deleteTaskImage } from '~/lib/.server/classroom/tasks';

/** DELETE /api/classroom/admin/task-images/:id -> {ok}. */
export const action = classroomRoute(
  async ({ params }) => {
    deleteTaskImage(requireParam(params, 'id'));
    return jsonOk({ ok: true });
  },
  { methods: ['DELETE'], admin: true },
);
