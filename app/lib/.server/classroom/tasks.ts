import { randomId } from './auth';
import { getDb, transaction } from './db';
import { ClassroomError, errors } from './errors';
import { logEvent } from './log';
import { detectTaskImageMime, TASK_LIMITS, type TaskImageMime } from '~/lib/classroom/tasks';
import type { AdminTask, RoomTask, TaskImage, TaskStatus, TaskTemplateInfo } from '~/lib/classroom/types';
import { t } from '~/lib/i18n/t';

/*
 * Room tasks (FR-17): the leader prepares tasks per room and releases them
 * during the session. Drafts are only ever returned by the admin functions;
 * participant reads go through listReleasedTasks / getTaskImageForViewer,
 * which filter on status = 'released' in SQL.
 *
 * Every change bumps rooms.tasks_version, so participants can poll a cheap
 * marker instead of the full list.
 */

export const TASK_IMAGE_URL_PREFIX = '/api/classroom/task-images/';

interface TaskRow {
  id: string;
  room_id: string;
  position: number;
  title: string;
  body: string;
  status: TaskStatus;
  start_released: number;
  released_at: number | null;
  created_at: number;
  updated_at: number;
}

interface ImageMetaRow {
  id: string;
  task_id: string;
  mime: TaskImageMime;
  size_bytes: number;
}

export interface TaskInput {
  title: string;
  body: string;
  startReleased: boolean;
}

/* ---------- errors ---------- */

export const taskErrors = {
  taskNotFound: () => new ClassroomError(404, 'task_not_found', t('Task not found.')),
  imageNotFound: () => new ClassroomError(404, 'not_found', t('Image not found.')),
  taskLimit: () =>
    new ClassroomError(
      409,
      'task_limit',
      t('A room can have at most {count} tasks.', { count: TASK_LIMITS.tasksPerRoom }),
    ),
  imageLimit: () =>
    new ClassroomError(
      409,
      'image_limit',
      t('A task can have at most {count} images.', { count: TASK_LIMITS.imagesPerTask }),
      { field: 'images' },
    ),
  imageTooLarge: () =>
    new ClassroomError(413, 'image_too_large', t('The image is too large (max. 3 MB).'), { field: 'images' }),
  imageType: () =>
    new ClassroomError(415, 'image_type', t('Only PNG, JPG or WebP images are allowed.'), { field: 'images' }),
  imageMissing: () => new ClassroomError(400, 'image_missing', t('Please choose an image.'), { field: 'images' }),
};

/* ---------- validation ---------- */

function charCount(value: string): number {
  return [...value].length;
}

export function normalizeTaskTitle(value: unknown): string {
  const title =
    typeof value === 'string'
      ? value
          .normalize('NFC')
          .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      : '';

  if (charCount(title) < 1 || charCount(title) > TASK_LIMITS.titleMaxChars) {
    throw new ClassroomError(400, 'invalid_input', t('Please enter a title with 1 to 80 characters.'), {
      field: 'title',
    });
  }

  return title;
}

/** Task text: line breaks are kept (CRLF becomes LF), other control characters go. */
export function normalizeTaskBody(value: unknown): string {
  const body =
    typeof value === 'string'
      ? value
          .normalize('NFC')
          .replace(/\r\n?/g, '\n')
          .replace(/[^\P{Cc}\n\t]/gu, '')
          .trim()
      : '';

  if (charCount(body) < 1 || charCount(body) > TASK_LIMITS.bodyMaxChars) {
    throw new ClassroomError(400, 'invalid_input', t('Please enter a task text with 1 to 4,000 characters.'), {
      field: 'body',
    });
  }

  return body;
}

function normalizeStartReleased(value: unknown): boolean {
  if (value === undefined || value === null) {
    return false;
  }

  if (typeof value !== 'boolean') {
    throw new ClassroomError(400, 'invalid_input', t('The request is invalid. Please reload the page and try again.'), {
      field: 'startReleased',
    });
  }

  return value;
}

/** Full task input (create). */
export function validateTaskInput(input: Record<string, unknown>): TaskInput {
  return {
    title: normalizeTaskTitle(input.title),
    body: normalizeTaskBody(input.body),
    startReleased: normalizeStartReleased(input.startReleased),
  };
}

/** Partial task input (PATCH): only the given fields are validated and returned. */
export function validateTaskPatch(input: Record<string, unknown>): Partial<TaskInput> {
  const patch: Partial<TaskInput> = {};

  if ('title' in input) {
    patch.title = normalizeTaskTitle(input.title);
  }

  if ('body' in input) {
    patch.body = normalizeTaskBody(input.body);
  }

  if ('startReleased' in input) {
    patch.startReleased = normalizeStartReleased(input.startReleased);
  }

  return patch;
}

/** Validate an uploaded image by its magic bytes and size. Returns the detected type. */
export function validateTaskImage(bytes: Uint8Array): TaskImageMime {
  if (bytes.byteLength === 0) {
    throw taskErrors.imageMissing();
  }

  if (bytes.byteLength > TASK_LIMITS.imageMaxBytes) {
    throw taskErrors.imageTooLarge();
  }

  const mime = detectTaskImageMime(bytes);

  if (!mime) {
    throw taskErrors.imageType();
  }

  return mime;
}

/* ---------- reads ---------- */

function getTaskRow(id: string): TaskRow | undefined {
  if (typeof id !== 'string' || !id) {
    return undefined;
  }

  return getDb().prepare('SELECT * FROM tasks WHERE id = ?').get(id) as TaskRow | undefined;
}

export function requireTask(id: string): TaskRow {
  const task = getTaskRow(id);

  if (!task) {
    throw taskErrors.taskNotFound();
  }

  return task;
}

/** Opaque change marker for a room's tasks: room id + version. */
export function getTasksMarker(roomId: string): string {
  const row = getDb().prepare('SELECT tasks_version FROM rooms WHERE id = ?').get(roomId) as
    { tasks_version: number | bigint } | undefined;

  return `${roomId}.${Number(row?.tasks_version ?? 0)}`;
}

function bumpVersion(roomId: string) {
  getDb().prepare('UPDATE rooms SET tasks_version = tasks_version + 1 WHERE id = ?').run(roomId);
}

function imagesByTask(taskIds: string[]): Map<string, TaskImage[]> {
  const result = new Map<string, TaskImage[]>();

  if (taskIds.length === 0) {
    return result;
  }

  const rows = getDb()
    .prepare(
      `SELECT id, task_id, mime, size_bytes FROM task_images
       WHERE task_id IN (${taskIds.map(() => '?').join(', ')})
       ORDER BY created_at, rowid`,
    )
    .all(...taskIds) as unknown as ImageMetaRow[];

  for (const row of rows) {
    const list = result.get(row.task_id) ?? [];
    list.push({ id: row.id, url: `${TASK_IMAGE_URL_PREFIX}${row.id}`, mime: row.mime, sizeBytes: row.size_bytes });
    result.set(row.task_id, list);
  }

  return result;
}

function shareCounts(roomId: string): Map<string, number> {
  const rows = getDb()
    .prepare(
      `SELECT task_id, COUNT(*) AS n FROM shares
       WHERE room_id = ? AND task_id IS NOT NULL AND deleted_at IS NULL
       GROUP BY task_id`,
    )
    .all(roomId) as Array<{ task_id: string; n: number | bigint }>;

  return new Map(rows.map((row) => [row.task_id, Number(row.n)]));
}

/** Start template metadata per task (FR-19), without the files. */
function templatesByTask(taskIds: string[]): Map<string, TaskTemplateInfo> {
  const result = new Map<string, TaskTemplateInfo>();

  if (taskIds.length === 0) {
    return result;
  }

  const rows = getDb()
    .prepare(
      `SELECT task_id, title, size_bytes, file_count, created_at FROM task_templates
       WHERE task_id IN (${taskIds.map(() => '?').join(', ')})`,
    )
    .all(...taskIds) as Array<{
    task_id: string;
    title: string;
    size_bytes: number;
    file_count: number;
    created_at: number;
  }>;

  for (const row of rows) {
    result.set(row.task_id, {
      title: row.title,
      sizeBytes: Number(row.size_bytes),
      fileCount: Number(row.file_count),
      createdAt: Number(row.created_at),
    });
  }

  return result;
}

function toAdminTask(
  row: TaskRow,
  images: TaskImage[],
  shareCount: number,
  template: TaskTemplateInfo | null,
): AdminTask {
  return {
    id: row.id,
    roomId: row.room_id,
    position: row.position,
    title: row.title,
    body: row.body,
    status: row.status,
    startReleased: row.start_released === 1,
    releasedAt: row.released_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    images,
    shareCount,
    template,
  };
}

/** All tasks of a room for the leader, drafts included, in creation order. */
export function listAdminTasks(roomId: string): AdminTask[] {
  const rows = getDb()
    .prepare('SELECT * FROM tasks WHERE room_id = ? ORDER BY position, rowid')
    .all(roomId) as unknown as TaskRow[];

  const ids = rows.map((row) => row.id);
  const images = imagesByTask(ids);
  const templates = templatesByTask(ids);
  const counts = shareCounts(roomId);

  return rows.map((row) =>
    toAdminTask(row, images.get(row.id) ?? [], counts.get(row.id) ?? 0, templates.get(row.id) ?? null),
  );
}

export function getAdminTask(id: string): AdminTask {
  const row = requireTask(id);

  return toAdminTask(
    row,
    imagesByTask([row.id]).get(row.id) ?? [],
    shareCounts(row.room_id).get(row.id) ?? 0,
    templatesByTask([row.id]).get(row.id) ?? null,
  );
}

const RELEASED_ORDER = 'ORDER BY released_at DESC, position DESC, rowid DESC';

/** The current task: the latest released task that is still released (FR-17). */
export function getCurrentTaskId(roomId: string): string | null {
  const row = getDb()
    .prepare(`SELECT id FROM tasks WHERE room_id = ? AND status = 'released' ${RELEASED_ORDER} LIMIT 1`)
    .get(roomId) as { id: string } | undefined;

  return row?.id ?? null;
}

/** Released tasks of a room for participants, newest release first. Drafts never appear. */
export function listReleasedTasks(roomId: string): RoomTask[] {
  const rows = getDb()
    .prepare(`SELECT * FROM tasks WHERE room_id = ? AND status = 'released' ${RELEASED_ORDER}`)
    .all(roomId) as unknown as TaskRow[];

  const ids = rows.map((row) => row.id);
  const images = imagesByTask(ids);
  const templates = templatesByTask(ids);

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    body: row.body,
    releasedAt: row.released_at ?? row.updated_at,
    updatedAt: row.updated_at,
    images: images.get(row.id) ?? [],
    hasTemplate: templates.has(row.id),
  }));
}

/** Task id if it belongs to the room (any status), else null. Used to assign shares. */
export function findRoomTaskId(roomId: string, taskId: unknown): string | null {
  if (typeof taskId !== 'string' || !taskId || taskId.length > 64) {
    return null;
  }

  const row = getDb().prepare('SELECT id FROM tasks WHERE id = ? AND room_id = ?').get(taskId, roomId) as
    { id: string } | undefined;

  return row?.id ?? null;
}

export type ImageViewer = { admin: true } | { admin: false; roomId: string };

/**
 * Image bytes for a viewer, or null when it does not exist or the viewer may
 * not see it: participants only get images of released tasks in their own room.
 */
export function getTaskImageForViewer(
  imageId: string,
  viewer: ImageViewer,
): { id: string; mime: TaskImageMime; data: Uint8Array } | null {
  if (typeof imageId !== 'string' || !/^[\w-]{10,64}$/.test(imageId)) {
    return null;
  }

  const row = getDb()
    .prepare(
      `SELECT i.id, i.mime, i.data, i.room_id, t.status
       FROM task_images i JOIN tasks t ON t.id = i.task_id
       WHERE i.id = ?`,
    )
    .get(imageId) as
    { id: string; mime: TaskImageMime; data: Uint8Array; room_id: string; status: TaskStatus } | undefined;

  if (!row) {
    return null;
  }

  if (!viewer.admin && (row.room_id !== viewer.roomId || row.status !== 'released')) {
    return null;
  }

  return { id: row.id, mime: row.mime, data: row.data };
}

/* ---------- writes ---------- */

function countRoomTasks(roomId: string): number {
  const row = getDb().prepare('SELECT COUNT(*) AS n FROM tasks WHERE room_id = ?').get(roomId) as { n: number };
  return Number(row.n);
}

function insertTask(roomId: string, input: TaskInput, now: number): string {
  const db = getDb();

  if (countRoomTasks(roomId) >= TASK_LIMITS.tasksPerRoom) {
    throw taskErrors.taskLimit();
  }

  const { next } = db
    .prepare('SELECT COALESCE(MAX(position), 0) + 1 AS next FROM tasks WHERE room_id = ?')
    .get(roomId) as { next: number };

  const id = randomId(16);

  /* "Released at start": the room is already running once it exists, so the task is out right away. */
  const status: TaskStatus = input.startReleased ? 'released' : 'draft';

  db.prepare(
    `INSERT INTO tasks (id, room_id, position, title, body, status, start_released, released_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    roomId,
    Number(next),
    input.title,
    input.body,
    status,
    input.startReleased ? 1 : 0,
    status === 'released' ? now : null,
    now,
    now,
  );

  return id;
}

/**
 * Create a task. With startReleased it is released immediately (the room
 * already runs); otherwise it starts as a draft.
 */
export function createTask(roomId: string, input: TaskInput, now = Date.now()): AdminTask {
  const db = getDb();

  if (!db.prepare('SELECT 1 FROM rooms WHERE id = ?').get(roomId)) {
    throw errors.roomNotFound();
  }

  const id = transaction(db, () => {
    const taskId = insertTask(roomId, input, now);
    bumpVersion(roomId);

    return taskId;
  });

  logEvent('task_created', { room: roomId, task: id });

  return getAdminTask(id);
}

/** Validate and create several tasks for a new room (all or nothing). */
export function createRoomTasks(roomId: string, inputs: TaskInput[], now = Date.now()): void {
  if (inputs.length === 0) {
    return;
  }

  const db = getDb();

  transaction(db, () => {
    for (const input of inputs) {
      insertTask(roomId, input, now);
    }

    bumpVersion(roomId);
  });
}

/**
 * Body limit for a room create request with tasks (duplicate flow): any task
 * list that passes validation must fit. Limits count characters, the body
 * bytes: 6 bytes per character covers 4-byte UTF-8 plus JSON escaping, plus
 * 64 KB for the room fields.
 */
export const ROOM_CREATE_BODY_BYTES =
  TASK_LIMITS.tasksPerRoom * (TASK_LIMITS.titleMaxChars + TASK_LIMITS.bodyMaxChars) * 6 + 64 * 1024;

/** Parse the optional `tasks` array of a room create request. */
export function validateTaskList(value: unknown): TaskInput[] {
  if (value === undefined || value === null) {
    return [];
  }

  if (!Array.isArray(value)) {
    throw new ClassroomError(400, 'invalid_input', t('The request is invalid. Please reload the page and try again.'), {
      field: 'tasks',
    });
  }

  if (value.length > TASK_LIMITS.tasksPerRoom) {
    throw taskErrors.taskLimit();
  }

  return value.map((entry) => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new ClassroomError(
        400,
        'invalid_input',
        t('The request is invalid. Please reload the page and try again.'),
        { field: 'tasks' },
      );
    }

    return validateTaskInput(entry as Record<string, unknown>);
  });
}

/**
 * Change title, text or the start flag. Turning the flag on for a task that
 * was never released releases it, the same as creating it with the flag (the
 * room already runs). Otherwise the status stays.
 */
export function updateTask(id: string, patch: Partial<TaskInput>, now = Date.now()): AdminTask {
  const task = requireTask(id);
  const db = getDb();
  const releaseNow = patch.startReleased === true && task.start_released === 0 && task.released_at === null;

  transaction(db, () => {
    db.prepare('UPDATE tasks SET title = ?, body = ?, start_released = ?, updated_at = ? WHERE id = ?').run(
      patch.title ?? task.title,
      patch.body ?? task.body,
      patch.startReleased === undefined ? task.start_released : patch.startReleased ? 1 : 0,
      now,
      id,
    );

    if (releaseNow) {
      db.prepare("UPDATE tasks SET status = 'released', released_at = ? WHERE id = ?").run(now, id);
    }

    bumpVersion(task.room_id);
  });

  logEvent('task_updated', { room: task.room_id, task: id });

  if (releaseNow) {
    logEvent('task_released', { room: task.room_id, task: id });
  }

  return getAdminTask(id);
}

/** Release a task. Releasing again makes it the current task (new released_at). */
export function releaseTask(id: string, now = Date.now()): AdminTask {
  const task = requireTask(id);
  const db = getDb();

  transaction(db, () => {
    db.prepare("UPDATE tasks SET status = 'released', released_at = ?, updated_at = ? WHERE id = ?").run(now, now, id);
    bumpVersion(task.room_id);
  });

  logEvent('task_released', { room: task.room_id, task: id });

  return getAdminTask(id);
}

/** Withdraw a task back to draft. Shares keep their assignment (FR-17). */
export function withdrawTask(id: string, now = Date.now()): AdminTask {
  const task = requireTask(id);
  const db = getDb();

  transaction(db, () => {
    db.prepare("UPDATE tasks SET status = 'draft', updated_at = ? WHERE id = ?").run(now, id);
    bumpVersion(task.room_id);
  });

  logEvent('task_withdrawn', { room: task.room_id, task: id });

  return getAdminTask(id);
}

/** Delete a task and its images. Its shares become "without task" (FK ON DELETE SET NULL). */
export function deleteTask(id: string): void {
  const task = requireTask(id);
  const db = getDb();

  transaction(db, () => {
    db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
    bumpVersion(task.room_id);
  });

  logEvent('task_deleted', { room: task.room_id, task: id });
}

/** Store an image for a task after checking type (magic bytes), size and count. */
export function addTaskImage(taskId: string, bytes: Uint8Array, now = Date.now()): TaskImage {
  const mime = validateTaskImage(bytes);
  const task = requireTask(taskId);
  const db = getDb();
  const id = randomId(16);

  transaction(db, () => {
    const { n } = db.prepare('SELECT COUNT(*) AS n FROM task_images WHERE task_id = ?').get(taskId) as { n: number };

    if (Number(n) >= TASK_LIMITS.imagesPerTask) {
      throw taskErrors.imageLimit();
    }

    db.prepare(
      'INSERT INTO task_images (id, task_id, room_id, mime, size_bytes, data, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(id, taskId, task.room_id, mime, bytes.byteLength, bytes, now);
    db.prepare('UPDATE tasks SET updated_at = ? WHERE id = ?').run(now, taskId);
    bumpVersion(task.room_id);
  });

  logEvent('task_image_added', { room: task.room_id, task: taskId, bytes: bytes.byteLength });

  return { id, url: `${TASK_IMAGE_URL_PREFIX}${id}`, mime, sizeBytes: bytes.byteLength };
}

export function deleteTaskImage(imageId: string, now = Date.now()): void {
  const db = getDb();

  const row = db.prepare('SELECT task_id, room_id FROM task_images WHERE id = ?').get(imageId) as
    { task_id: string; room_id: string } | undefined;

  if (!row) {
    throw taskErrors.imageNotFound();
  }

  transaction(db, () => {
    db.prepare('DELETE FROM task_images WHERE id = ?').run(imageId);
    db.prepare('UPDATE tasks SET updated_at = ? WHERE id = ?').run(now, row.task_id);
    bumpVersion(row.room_id);
  });

  logEvent('task_image_deleted', { room: row.room_id, task: row.task_id });
}

/**
 * Copy all tasks with their images and start templates into another room (FR-04 duplicate, FR-19).
 * In the copy, tasks are drafts except those released at start.
 */
export function copyRoomTasks(fromRoomId: string, toRoomId: string, now = Date.now()): number {
  const db = getDb();

  const rows = db
    .prepare('SELECT * FROM tasks WHERE room_id = ? ORDER BY position, rowid')
    .all(fromRoomId) as unknown as TaskRow[];

  if (rows.length === 0) {
    return 0;
  }

  transaction(db, () => {
    for (const row of rows) {
      const id = randomId(16);
      const released = row.start_released === 1;

      db.prepare(
        `INSERT INTO tasks (id, room_id, position, title, body, status, start_released, released_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        toRoomId,
        row.position,
        row.title,
        row.body,
        released ? 'released' : 'draft',
        row.start_released,
        released ? now : null,
        now,
        now,
      );

      const images = db
        .prepare('SELECT id FROM task_images WHERE task_id = ? ORDER BY created_at, rowid')
        .all(row.id) as Array<{ id: string }>;

      images.forEach((image, index) => {
        db.prepare(
          `INSERT INTO task_images (id, task_id, room_id, mime, size_bytes, data, created_at)
           SELECT ?, ?, ?, mime, size_bytes, data, ? FROM task_images WHERE id = ?`,
        ).run(randomId(16), id, toRoomId, now + index, image.id);
      });

      db.prepare(
        `INSERT INTO task_templates (task_id, room_id, title, files_gz, size_bytes, file_count, created_at)
         SELECT ?, ?, title, files_gz, size_bytes, file_count, ? FROM task_templates WHERE task_id = ?`,
      ).run(id, toRoomId, now, row.id);
    }

    bumpVersion(toRoomId);
  });

  return rows.length;
}
