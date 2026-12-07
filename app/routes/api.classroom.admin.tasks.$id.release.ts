import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute, requireParam } from '~/lib/.server/classroom/http';
import { releaseTask } from '~/lib/.server/classroom/tasks';

/** POST /api/classroom/admin/tasks/:id/release -> {task}. The task becomes the current task. */
export const action = classroomRoute(async ({ params }) => jsonOk({ task: releaseTask(requireParam(params, 'id')) }), {
  methods: ['POST'],
  admin: true,
});
