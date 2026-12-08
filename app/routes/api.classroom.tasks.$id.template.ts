import { requireParticipant } from '~/lib/.server/classroom/auth';
import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute, requireParam } from '~/lib/.server/classroom/http';
import { getTaskTemplateForParticipant, templateErrors } from '~/lib/.server/classroom/task-templates';

/**
 * GET /api/classroom/tasks/:id/template -> {title, files} (FR-19). Only for a
 * released task of the participant's own room; drafts, other rooms and tasks
 * without template are a 404.
 */
export const loader = classroomRoute(
  async ({ request, params }) => {
    const { room } = requireParticipant(request);
    const template = getTaskTemplateForParticipant(requireParam(params, 'id'), room.id);

    if (!template) {
      throw templateErrors.templateNotFound();
    }

    return jsonOk(template, { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } });
  },
  { methods: ['GET'] },
);
