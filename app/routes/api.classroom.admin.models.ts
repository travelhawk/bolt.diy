import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute } from '~/lib/.server/classroom/http';
import { listBackendModels } from '~/lib/.server/classroom/models';

/** GET /api/classroom/admin/models[?refresh=1] -> backend models with prices per million tokens (cached 1 h). */
export const loader = classroomRoute(
  async ({ request }) => {
    const force = new URL(request.url).searchParams.get('refresh') === '1';
    return jsonOk({ models: await listBackendModels({ force }) });
  },
  { methods: ['GET'], admin: true },
);
