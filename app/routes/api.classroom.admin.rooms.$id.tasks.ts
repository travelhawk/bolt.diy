import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute, readJsonObject, requireParam } from '~/lib/.server/classroom/http';
import { requireRoom } from '~/lib/.server/classroom/rooms';
import {
  createTask,
  getCurrentTaskId,
  getTasksMarker,
  listAdminTasks,
  validateTaskInput,
} from '~/lib/.server/classroom/tasks';
import type { AdminTaskList } from '~/lib/classroom/types';

/** GET /api/classroom/admin/rooms/:id/tasks -> all tasks incl. drafts, the current task and the change marker (FR-17). */
export const loader = classroomRoute(
  async ({ params }) => {
    const room = requireRoom(requireParam(params, 'id'));
    const tasks = listAdminTasks(room.id);
    const currentId = getCurrentTaskId(room.id);

    const result: AdminTaskList = {
      tasks,
      currentTask: tasks.find((task) => task.id === currentId) ?? null,
      marker: getTasksMarker(room.id),
    };

    return jsonOk(result);
  },
  { methods: ['GET'], admin: true },
);

/** POST /api/classroom/admin/rooms/:id/tasks {title, body, startReleased?} -> 201 {task}. */
export const action = classroomRoute(
  async ({ request, params }) => {
    const room = requireRoom(requireParam(params, 'id'));
    const input = validateTaskInput(await readJsonObject(request));

    return jsonOk({ task: createTask(room.id, input) }, { status: 201 });
  },
  { methods: ['POST'], admin: true },
);
