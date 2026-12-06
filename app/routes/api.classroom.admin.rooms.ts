import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute, getOrigin, readJsonObject } from '~/lib/.server/classroom/http';
import { listBackendModels } from '~/lib/.server/classroom/models';
import { createRoom, listRooms, toAdminRoom, validateRoomInput } from '~/lib/.server/classroom/rooms';

/** GET /api/classroom/admin/rooms -> all rooms. */
export const loader = classroomRoute(
  async ({ request }) => {
    const origin = getOrigin(request);
    return jsonOk({ rooms: listRooms().map((room) => toAdminRoom(room, { origin })) });
  },
  { methods: ['GET'], admin: true },
);

/** POST /api/classroom/admin/rooms -> create a room (FR-04). Returns the room with its password. */
export const action = classroomRoute(
  async ({ request }) => {
    const body = await readJsonObject(request);
    const models = await listBackendModels();
    const input = validateRoomInput(body, { availableModels: new Map(models.map((model) => [model.id, model.name])) });
    const { room } = createRoom(input);

    return jsonOk({ room: toAdminRoom(room, { origin: getOrigin(request), includePassword: true }) }, { status: 201 });
  },
  { methods: ['POST'], admin: true },
);
