import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute, readBodyBytes, requireParam } from '~/lib/.server/classroom/http';
import { addTaskImage, requireTask, taskErrors } from '~/lib/.server/classroom/tasks';
import { TASK_LIMITS } from '~/lib/classroom/tasks';

/**
 * POST /api/classroom/admin/tasks/:id/images -> 201 {image}. The body is the raw
 * image file (any Content-Type); the type is taken from the magic bytes only.
 */
export const action = classroomRoute(
  async ({ request, params }) => {
    const task = requireTask(requireParam(params, 'id'));
    const bytes = await readBodyBytes(request, TASK_LIMITS.imageMaxBytes, taskErrors.imageTooLarge);

    return jsonOk({ image: addTaskImage(task.id, bytes) }, { status: 201 });
  },
  { methods: ['POST'], admin: true },
);
