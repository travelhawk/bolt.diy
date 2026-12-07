import { getDb, transaction } from '~/lib/.server/classroom/db';
import { jsonOk } from '~/lib/.server/classroom/errors';
import { classroomRoute, getOrigin, readJsonObject } from '~/lib/.server/classroom/http';
import { listBackendModels } from '~/lib/.server/classroom/models';
import {
  createRoom,
  listRooms,
  toAdminRoom,
  toAvailableModels,
  validateRoomInput,
} from '~/lib/.server/classroom/rooms';
import { createRoomTasks, ROOM_CREATE_BODY_BYTES, validateTaskList } from '~/lib/.server/classroom/tasks';

/** GET /api/classroom/admin/rooms -> all rooms. */
export const loader = classroomRoute(
  async ({ request }) => {
    const origin = getOrigin(request);
    return jsonOk({ rooms: listRooms().map((room) => toAdminRoom(room, { origin })) });
  },
  { methods: ['GET'], admin: true },
);

/**
 * POST /api/classroom/admin/rooms -> create a room (FR-04). Returns the room with its password.
 * Optional `tasks: [{title, body, startReleased?}]` are created with it (FR-17, images are uploaded afterwards).
 */
export const action = classroomRoute(
  async ({ request }) => {
    const body = await readJsonObject(request, ROOM_CREATE_BODY_BYTES);
    const models = await listBackendModels();
    const input = validateRoomInput(body, { availableModels: toAvailableModels(models) });
    const tasks = validateTaskList(body.tasks);

    const { room } = transaction(getDb(), () => {
      const created = createRoom(input);
      createRoomTasks(created.room.id, tasks);

      return created;
    });

    return jsonOk({ room: toAdminRoom(room, { origin: getOrigin(request), includePassword: true }) }, { status: 201 });
  },
  { methods: ['POST'], admin: true },
);
