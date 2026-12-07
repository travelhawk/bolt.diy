import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute, readJsonObject, requireParam } from '~/lib/.server/classroom/http';
import { deleteTask, getAdminTask, updateTask, validateTaskPatch } from '~/lib/.server/classroom/tasks';

/** GET /api/classroom/admin/tasks/:id -> {task}. */
export const loader = classroomRoute(async ({ params }) => jsonOk({ task: getAdminTask(requireParam(params, 'id')) }), {
  methods: ['GET'],
  admin: true,
});

/** PATCH {title?, body?, startReleased?} -> {task}; DELETE -> {ok} (shares become "without task"). */
export const action = classroomRoute(
  async ({ request, params }) => {
    const id = requireParam(params, 'id');

    if (request.method === 'DELETE') {
      deleteTask(id);
      return jsonOk({ ok: true });
    }

    const patch = validateTaskPatch(await readJsonObject(request));

    return jsonOk({ task: updateTask(id, patch) });
  },
  { methods: ['PATCH', 'DELETE'], admin: true },
);
