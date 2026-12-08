import { getClassroomConfig } from '~/lib/.server/classroom/config';
import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute, readJsonObject, requireParam } from '~/lib/.server/classroom/http';
import { copyTaskTemplate, removeTaskTemplate, setTaskTemplateFromShare } from '~/lib/.server/classroom/task-templates';

/**
 * POST {shareId} -> {task}: copy a shared project (any room) as start template (FR-19).
 * POST {fromTaskId} -> {task}: copy another task's template (room duplicate).
 * DELETE -> {task}: remove the template.
 */
export const action = classroomRoute(
  async ({ request, params }) => {
    const id = requireParam(params, 'id');

    if (request.method === 'DELETE') {
      return jsonOk({ task: removeTaskTemplate(id) });
    }

    const body = await readJsonObject(request);

    if ('fromTaskId' in body) {
      return jsonOk({ task: copyTaskTemplate(id, body.fromTaskId) });
    }

    return jsonOk({ task: setTaskTemplateFromShare(id, body.shareId, getClassroomConfig().shareMaxBytes) });
  },
  { methods: ['POST', 'DELETE'], admin: true },
);
