import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { getDb, migrate, MIGRATIONS, SCHEMA_VERSION } from './db';
import type { ClassroomError } from './errors';
import { purgeExpiredRooms } from './lifecycle';
import { closeRoom, createRoom, deleteRoom, duplicateRoom, joinAsLeader } from './rooms';
import { createShare } from './shares';
import {
  addTaskImage,
  copyRoomTasks,
  createRoomTasks,
  createTask,
  deleteTask,
  deleteTaskImage,
  findRoomTaskId,
  getCurrentTaskId,
  getTaskImageForViewer,
  getTasksMarker,
  listAdminTasks,
  listReleasedTasks,
  normalizeTaskBody,
  releaseTask,
  updateTask,
  validateTaskImage,
  validateTaskInput,
  validateTaskList,
  validateTaskPatch,
  withdrawTask,
} from './tasks';
import { captureError, JPEG, PNG, roomInput, useClassroomTestEnv, WEBP } from './test-helpers';
import { detectTaskImageMime, TASK_LIMITS } from '~/lib/classroom/tasks';

const task = (title = 'Aufgabe 1', extra: Record<string, unknown> = {}) =>
  validateTaskInput({ title, body: 'Baue eine Seite.\nMit zwei Zeilen.', ...extra });

function setup() {
  const { room } = createRoom(roomInput());
  return room;
}

function err(fn: () => unknown) {
  return captureError(fn) as ClassroomError;
}

describe('task validation', () => {
  useClassroomTestEnv();

  it('accepts titles of 1 to 80 characters and keeps line breaks in the text', () => {
    expect(validateTaskInput({ title: '  A  ', body: ' x ' })).toEqual({ title: 'A', body: 'x', startReleased: false });
    expect(
      validateTaskInput({ title: 'ä'.repeat(80), body: 'y'.repeat(4000), startReleased: true }).startReleased,
    ).toBe(true);
    expect(normalizeTaskBody('Zeile 1\r\nZeile 2\n\n\tZeile 3\u0007')).toBe('Zeile 1\nZeile 2\n\n\tZeile 3');
  });

  it('rejects empty or too long titles and texts with German messages', () => {
    expect(err(() => validateTaskInput({ title: '', body: 'x' }))).toMatchObject({
      statusCode: 400,
      code: 'invalid_input',
      field: 'title',
      message: 'Bitte gib einen Titel mit 1 bis 80 Zeichen ein.',
    });
    expect(err(() => validateTaskInput({ title: 'x'.repeat(81), body: 'x' })).field).toBe('title');
    expect(err(() => validateTaskInput({ title: 'x', body: '   ' }))).toMatchObject({
      field: 'body',
      message: 'Bitte gib einen Aufgabentext mit 1 bis 4.000 Zeichen ein.',
    });
    expect(err(() => validateTaskInput({ title: 'x', body: 'y'.repeat(4001) })).field).toBe('body');
    expect(err(() => validateTaskInput({ title: 'x', body: 'y', startReleased: 'yes' })).field).toBe('startReleased');
  });

  it('validates only the fields of a patch', () => {
    expect(validateTaskPatch({ body: 'neu' })).toEqual({ body: 'neu' });
    expect(err(() => validateTaskPatch({ title: '' })).field).toBe('title');
  });

  it('detects PNG, JPEG and WebP by magic bytes only', () => {
    expect(detectTaskImageMime(PNG)).toBe('image/png');
    expect(detectTaskImageMime(JPEG)).toBe('image/jpeg');
    expect(detectTaskImageMime(WEBP)).toBe('image/webp');
    expect(detectTaskImageMime(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(detectTaskImageMime(new TextEncoder().encode('GIF89a......'))).toBeNull();
    expect(
      detectTaskImageMime(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x41, 0x56, 0x49, 0x20])),
    ).toBeNull();
  });

  it('rejects fake extensions, empty files and images over 3 MB in German', () => {
    const fakePng = new TextEncoder().encode('this is not a png, only named like one');

    expect(err(() => validateTaskImage(fakePng))).toMatchObject({
      statusCode: 415,
      code: 'image_type',
      message: 'Erlaubt sind nur Bilder im Format PNG, JPG oder WebP.',
    });
    expect(err(() => validateTaskImage(new Uint8Array()))).toMatchObject({ statusCode: 400, code: 'image_missing' });

    const big = new Uint8Array(TASK_LIMITS.imageMaxBytes + 1);
    big.set(PNG);
    expect(err(() => validateTaskImage(big))).toMatchObject({
      statusCode: 413,
      code: 'image_too_large',
      message: 'Das Bild ist zu groß (max. 3 MB).',
    });

    const exact = new Uint8Array(TASK_LIMITS.imageMaxBytes);
    exact.set(PNG);
    expect(validateTaskImage(exact)).toBe('image/png');
  });

  it('limits the task list of a new room to 20', () => {
    expect(validateTaskList(undefined)).toEqual([]);
    expect(err(() => validateTaskList('x')).field).toBe('tasks');
    expect(err(() => validateTaskList(Array.from({ length: 21 }, () => ({ title: 't', body: 'b' })))).code).toBe(
      'task_limit',
    );
  });
});

describe('tasks', () => {
  useClassroomTestEnv();

  it('creates drafts in creation order; start-released tasks are released right away', () => {
    const room = setup();
    const first = createTask(room.id, task('Eins'), 1000);
    const second = createTask(room.id, task('Zwei', { startReleased: true }), 2000);

    expect(first).toMatchObject({ status: 'draft', releasedAt: null, startReleased: false, position: 1, images: [] });
    expect(second).toMatchObject({ status: 'released', releasedAt: 2000, startReleased: true, position: 2 });
    expect(listAdminTasks(room.id).map((entry) => entry.title)).toEqual(['Eins', 'Zwei']);
  });

  it('never shows drafts to participants and lists released tasks newest first', () => {
    const room = setup();
    const a = createTask(room.id, task('A'), 1000);
    const b = createTask(room.id, task('B'), 2000);
    createTask(room.id, task('Entwurf'), 3000);

    expect(listReleasedTasks(room.id)).toEqual([]);
    expect(getCurrentTaskId(room.id)).toBeNull();

    releaseTask(b.id, 4000);
    releaseTask(a.id, 5000);

    expect(listReleasedTasks(room.id).map((entry) => entry.title)).toEqual(['A', 'B']);
    expect(getCurrentTaskId(room.id)).toBe(a.id);

    withdrawTask(a.id, 6000);
    expect(listReleasedTasks(room.id).map((entry) => entry.title)).toEqual(['B']);
    expect(getCurrentTaskId(room.id)).toBe(b.id);
    expect(JSON.stringify(listReleasedTasks(room.id))).not.toContain('Entwurf');
  });

  it('allows at most 20 tasks per room', () => {
    const room = setup();

    for (let i = 0; i < 20; i++) {
      createTask(room.id, task(`T${i}`));
    }

    expect(err(() => createTask(room.id, task('21')))).toMatchObject({
      statusCode: 409,
      code: 'task_limit',
      message: 'Ein Raum kann höchstens 20 Aufgaben haben.',
    });

    const other = setup();
    expect(() => createTask(other.id, task('anderer Raum'))).not.toThrow();
  });

  it('updates fields without touching the status and bumps the change marker', () => {
    const room = setup();
    const created = createTask(room.id, task('Alt'));
    const before = getTasksMarker(room.id);

    const updated = updateTask(created.id, { title: 'Neu', body: 'Neuer Text' }, 5000);

    expect(updated).toMatchObject({ title: 'Neu', body: 'Neuer Text', status: 'draft', updatedAt: 5000 });
    expect(getTasksMarker(room.id)).not.toBe(before);
    expect(getTasksMarker(room.id)).toMatch(new RegExp(`^${room.id}\\.\\d+$`));
  });

  it('releases a draft that never was out when "released at start" is turned on later, like on create', () => {
    const room = setup();
    const draft = createTask(room.id, task('Entwurf'));

    expect(updateTask(draft.id, { startReleased: true }, 5000)).toMatchObject({
      status: 'released',
      startReleased: true,
      releasedAt: 5000,
    });
    expect(listReleasedTasks(room.id).map((entry) => entry.id)).toEqual([draft.id]);

    // A withdrawn task stays withdrawn: turning the flag off and on again does not release it.
    withdrawTask(draft.id, 6000);
    updateTask(draft.id, { startReleased: false }, 7000);
    expect(updateTask(draft.id, { startReleased: true }, 8000)).toMatchObject({ status: 'draft', releasedAt: 5000 });
  });

  it('stores up to 3 images and serves them only to the right viewers', () => {
    const room = setup();
    const other = setup();
    const draft = createTask(room.id, task('Mit Bild'));
    const png = addTaskImage(draft.id, PNG);
    addTaskImage(draft.id, JPEG);
    addTaskImage(draft.id, WEBP);

    expect(png).toMatchObject({
      mime: 'image/png',
      sizeBytes: PNG.byteLength,
      url: `/api/classroom/task-images/${png.id}`,
    });
    expect(err(() => addTaskImage(draft.id, PNG))).toMatchObject({ statusCode: 409, code: 'image_limit' });
    expect(listAdminTasks(room.id)[0].images.map((image) => image.mime)).toEqual([
      'image/png',
      'image/jpeg',
      'image/webp',
    ]);

    // Draft: admin only.
    expect(getTaskImageForViewer(png.id, { admin: true })?.mime).toBe('image/png');
    expect(getTaskImageForViewer(png.id, { admin: false, roomId: room.id })).toBeNull();

    releaseTask(draft.id);
    expect(Buffer.from(getTaskImageForViewer(png.id, { admin: false, roomId: room.id })!.data)).toEqual(
      Buffer.from(PNG),
    );
    expect(getTaskImageForViewer(png.id, { admin: false, roomId: other.id })).toBeNull();
    expect(getTaskImageForViewer('../../etc', { admin: true })).toBeNull();

    deleteTaskImage(png.id);
    expect(getTaskImageForViewer(png.id, { admin: true })).toBeNull();
    expect(err(() => deleteTaskImage(png.id)).statusCode).toBe(404);
  });

  it('deleting a task removes its images and leaves its shares without task', () => {
    const room = setup();
    const { participant } = joinAsLeader(room.id);
    const created = createTask(room.id, task('Weg'), 1000);
    const image = addTaskImage(created.id, PNG);

    const share = createShare({
      roomId: room.id,
      participantId: participant.id,
      title: 'P',
      files: { 'a.txt': { content: 'a', isBinary: false } },
      maxBytes: 10_000,
      taskId: created.id,
    });

    expect(listAdminTasks(room.id)[0].shareCount).toBe(1);

    deleteTask(created.id);

    expect(listAdminTasks(room.id)).toEqual([]);
    expect(getTaskImageForViewer(image.id, { admin: true })).toBeNull();
    expect(getDb().prepare('SELECT task_id FROM shares WHERE id = ?').get(share.id)).toEqual({ task_id: null });
    expect(err(() => deleteTask(created.id))).toMatchObject({ statusCode: 404, code: 'task_not_found' });
  });

  it('withdrawing keeps the share assignment', () => {
    const room = setup();
    const created = createTask(room.id, task('Bleibt', { startReleased: true }));

    const { id } = createShare({
      roomId: room.id,
      participantId: null,
      title: 'P',
      files: { 'a.txt': { content: 'a', isBinary: false } },
      maxBytes: 10_000,
      taskId: created.id,
    });

    withdrawTask(created.id);

    expect(getDb().prepare('SELECT task_id FROM shares WHERE id = ?').get(id)).toEqual({ task_id: created.id });
  });

  it('finds task ids only inside the room', () => {
    const room = setup();
    const other = setup();
    const own = createTask(room.id, task());
    const foreign = createTask(other.id, task());

    expect(findRoomTaskId(room.id, own.id)).toBe(own.id);
    expect(findRoomTaskId(room.id, foreign.id)).toBeNull();
    expect(findRoomTaskId(room.id, 42)).toBeNull();
    expect(findRoomTaskId(room.id, null)).toBeNull();
  });

  it('creates the tasks of a new room in one go', () => {
    const room = setup();
    createRoomTasks(room.id, [task('Start', { startReleased: true }), task('Später')], 7000);

    expect(listAdminTasks(room.id).map((entry) => [entry.title, entry.status])).toEqual([
      ['Start', 'released'],
      ['Später', 'draft'],
    ]);
    expect(listReleasedTasks(room.id).map((entry) => entry.title)).toEqual(['Start']);
  });
});

describe('tasks and the room lifecycle (FR-04, FR-05)', () => {
  useClassroomTestEnv();

  it('duplicating copies tasks and images; only start-released tasks are released in the copy', () => {
    const room = setup();
    const draft = createTask(room.id, task('Entwurf'));
    const start = createTask(room.id, task('Start', { startReleased: true }));
    const later = createTask(room.id, task('Später freigegeben'));
    releaseTask(later.id);
    addTaskImage(draft.id, PNG);
    addTaskImage(start.id, JPEG);

    const { room: copy } = duplicateRoom(room.id, {}, Date.now());
    const copied = listAdminTasks(copy.id);

    expect(copied.map((entry) => [entry.title, entry.status, entry.startReleased])).toEqual([
      ['Entwurf', 'draft', false],
      ['Start', 'released', true],
      ['Später freigegeben', 'draft', false],
    ]);
    expect(copied[0].images).toHaveLength(1);
    expect(copied[0].images[0].id).not.toBe(listAdminTasks(room.id)[0].images[0].id);
    expect(copied[1].images[0].mime).toBe('image/jpeg');
    expect(copied.every((entry) => entry.shareCount === 0)).toBe(true);
    expect(copyRoomTasks(setup().id, copy.id)).toBe(0);
  });

  it('deleting a room deletes its tasks and images', () => {
    const room = setup();
    const created = createTask(room.id, task('X', { startReleased: true }));
    const image = addTaskImage(created.id, PNG);

    deleteRoom(room.id);

    expect(getTaskImageForViewer(image.id, { admin: true })).toBeNull();
    expect(getDb().prepare('SELECT COUNT(*) AS n FROM tasks').get()).toEqual({ n: 0 });
    expect(getDb().prepare('SELECT COUNT(*) AS n FROM task_images').get()).toEqual({ n: 0 });
  });

  it('the retention purge deletes tasks and images too', () => {
    const room = setup();
    const created = createTask(room.id, task('X'));
    const image = addTaskImage(created.id, PNG);
    const now = Date.now();
    closeRoom(room.id, now);

    purgeExpiredRooms(getDb(), now + 31 * 24 * 60 * 60 * 1000, 30);

    expect(getTaskImageForViewer(image.id, { admin: true })).toBeNull();
    expect(getDb().prepare('SELECT COUNT(*) AS n FROM task_images').get()).toEqual({ n: 0 });
  });
});

describe('migration to schema v2', () => {
  it('adds tasks to an existing v1 database and keeps its shares', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON');
    db.exec(MIGRATIONS[0]);
    db.exec('PRAGMA user_version = 1');
    db.prepare(
      `INSERT INTO rooms (id, slug, name, password_hash, password_enc, budget_total_usd, budget_person_usd, models_json,
         default_model, ends_at, created_at) VALUES ('r', 's', 'n', 'h', 'e', 1, 1, '[]', 'm', 1, 1)`,
    ).run();
    db.prepare(
      "INSERT INTO shares (id, room_id, title, files_gz, size_bytes, created_at) VALUES ('s1', 'r', 't', x'00', 1, 1)",
    ).run();

    migrate(db);

    expect((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(SCHEMA_VERSION);
    expect(db.prepare('SELECT task_id FROM shares').get()).toEqual({ task_id: null });
    expect(db.prepare('SELECT tasks_version FROM rooms').get()).toEqual({ tasks_version: 0 });
    db.close();
  });
});
