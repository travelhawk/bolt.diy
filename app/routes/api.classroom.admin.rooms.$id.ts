import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute, getOrigin, readJsonObject, requireParam } from '~/lib/.server/classroom/http';
import { listBackendModels } from '~/lib/.server/classroom/models';
import {
  deleteRoom,
  requireRoom,
  roomToInput,
  toAdminRoom,
  updateRoom,
  validateRoomInput,
} from '~/lib/.server/classroom/rooms';

const EDITABLE = ['name', 'leader', 'budgetTotalUsd', 'budgetPersonUsd', 'models', 'defaultModel', 'endsAt'] as const;

/** GET /api/classroom/admin/rooms/:id -> room with password and join link. */
export const loader = classroomRoute(
  async ({ request, params }) => {
    const room = requireRoom(requireParam(params, 'id'));
    return jsonOk({ room: toAdminRoom(room, { origin: getOrigin(request), includePassword: true }) });
  },
  { methods: ['GET'], admin: true },
);

/** PATCH edits fields (FR-04); DELETE removes the room and all its data (FR-05). */
export const action = classroomRoute(
  async ({ request, params }) => {
    const id = requireParam(params, 'id');

    if (request.method === 'DELETE') {
      deleteRoom(id);
      return jsonOk({ ok: true });
    }

    const room = requireRoom(id);
    const body = await readJsonObject(request);
    const patch: Record<string, unknown> = {};

    for (const key of EDITABLE) {
      if (key in body) {
        patch[key] = body[key];
      }
    }

    const availableModels =
      'models' in patch ? new Map((await listBackendModels()).map((model) => [model.id, model.name])) : null;
    const input = validateRoomInput(
      { ...roomToInput(room), ...patch },
      { availableModels, checkEndsAt: 'endsAt' in patch },
    );

    const updated = updateRoom(id, input);

    return jsonOk({ room: toAdminRoom(updated, { origin: getOrigin(request), includePassword: true }) });
  },
  { methods: ['PATCH', 'DELETE'], admin: true },
);
