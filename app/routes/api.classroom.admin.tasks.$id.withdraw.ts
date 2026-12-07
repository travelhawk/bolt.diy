import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute, requireParam } from '~/lib/.server/classroom/http';
import { withdrawTask } from '~/lib/.server/classroom/tasks';

/** POST /api/classroom/admin/tasks/:id/withdraw -> {task} back to draft. Share assignments stay. */
export const action = classroomRoute(async ({ params }) => jsonOk({ task: withdrawTask(requireParam(params, 'id')) }), {
  methods: ['POST'],
  admin: true,
});
