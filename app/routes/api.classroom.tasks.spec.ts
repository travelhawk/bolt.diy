import { createStaticHandler, RouterContextProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as adminLogin from './api.classroom.admin.login';
import * as adminRooms from './api.classroom.admin.rooms';
import * as adminRoom from './api.classroom.admin.rooms.$id';
import * as adminRoomDuplicate from './api.classroom.admin.rooms.$id.duplicate';
import * as adminRoomShares from './api.classroom.admin.rooms.$id.shares';
import * as adminRoomTasks from './api.classroom.admin.rooms.$id.tasks';
import * as adminShares from './api.classroom.admin.shares';
import * as adminShareDelete from './api.classroom.admin.shares.$id';
import * as adminTaskImage from './api.classroom.admin.task-images.$id';
import * as adminTask from './api.classroom.admin.tasks.$id';
import * as adminTaskImages from './api.classroom.admin.tasks.$id.images';
import * as adminTaskRelease from './api.classroom.admin.tasks.$id.release';
import * as adminTaskTemplate from './api.classroom.admin.tasks.$id.template';
import * as adminTaskWithdraw from './api.classroom.admin.tasks.$id.withdraw';
import * as join from './api.classroom.join';
import * as share from './api.classroom.share';
import * as shareGet from './api.classroom.share.$id';
import * as taskImage from './api.classroom.task-images.$id';
import * as tasks from './api.classroom.tasks';
import * as taskTemplate from './api.classroom.tasks.$id.template';
import { JPEG, PNG, TEST_ADMIN_PASSWORD, useClassroomTestEnv, WEBP } from '~/lib/.server/classroom/test-helpers';
import { TASK_LIMITS } from '~/lib/classroom/tasks';
import routes from '~/routes';

/*
 * FR-17 room tasks over HTTP: admin CRUD, image upload by magic bytes,
 * participant visibility (drafts never leak), polling marker, image access,
 * share assignment and the gallery filter.
 */

type RouteModule = { loader?: (args: any) => Promise<Response>; action?: (args: any) => Promise<Response> };

const MODULES: Record<string, RouteModule> = {
  'routes/api.classroom.admin.login.ts': adminLogin,
  'routes/api.classroom.admin.rooms.ts': adminRooms,
  'routes/api.classroom.admin.rooms.$id.ts': adminRoom,
  'routes/api.classroom.admin.rooms.$id.duplicate.ts': adminRoomDuplicate,
  'routes/api.classroom.admin.rooms.$id.shares.ts': adminRoomShares,
  'routes/api.classroom.admin.rooms.$id.tasks.ts': adminRoomTasks,
  'routes/api.classroom.admin.tasks.$id.ts': adminTask,
  'routes/api.classroom.admin.tasks.$id.release.ts': adminTaskRelease,
  'routes/api.classroom.admin.tasks.$id.withdraw.ts': adminTaskWithdraw,
  'routes/api.classroom.admin.tasks.$id.images.ts': adminTaskImages,
  'routes/api.classroom.admin.task-images.$id.ts': adminTaskImage,
  'routes/api.classroom.join.ts': join,
  'routes/api.classroom.share.ts': share,
  'routes/api.classroom.share.$id.ts': shareGet,
  'routes/api.classroom.tasks.ts': tasks,
  'routes/api.classroom.task-images.$id.ts': taskImage,
  'routes/api.classroom.admin.shares.ts': adminShares,
  'routes/api.classroom.admin.shares.$id.ts': adminShareDelete,
  'routes/api.classroom.admin.tasks.$id.template.ts': adminTaskTemplate,
  'routes/api.classroom.tasks.$id.template.ts': taskTemplate,
};

const manifest = routes.filter((route) => route.file in MODULES);

const { queryRoute } = createStaticHandler(
  manifest.map((route) => ({ id: route.file, path: route.path, ...MODULES[route.file] })),
);

const MODEL_LIST = {
  data: [
    {
      id: 'anthropic/claude-sonnet-4.5',
      name: 'Claude Sonnet 4.5',
      pricing: { prompt: '0.000003', completion: '0.000015' },
      architecture: { input_modalities: ['text', 'image'] },
    },
    { id: 'openai/gpt-5-mini', name: 'GPT-5 mini', pricing: { prompt: '0.00000025', completion: '0.000002' } },
  ],
};

class Client {
  readonly cookies = new Map<string, string>();

  constructor(readonly ip = '198.51.100.1') {}

  async call(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<{ status: number; body: any; headers: Headers; bytes: Uint8Array }> {
    const requestHeaders = new Headers(headers);

    if (this.cookies.size > 0) {
      requestHeaders.set('cookie', [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; '));
    }

    let payload: BodyInit | undefined;

    if (body instanceof Uint8Array) {
      payload = body as Uint8Array<ArrayBuffer>;
    } else if (body !== undefined) {
      requestHeaders.set('content-type', 'application/json');
      payload = JSON.stringify(body);
    }

    const request = new Request(`http://localhost${path}`, { method, headers: requestHeaders, body: payload });
    const requestContext = Object.assign(new RouterContextProvider(), { clientAddress: this.ip, cloudflare: {} });
    const response = (await queryRoute(request, { requestContext })) as Response;

    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(';');
      const [name, ...rest] = pair.split('=');
      this.cookies.set(name, rest.join('='));
    }

    const bytes = new Uint8Array(await response.arrayBuffer());
    const text = new TextDecoder().decode(bytes);

    let json: any;

    try {
      json = text ? JSON.parse(text) : undefined;
    } catch {
      json = undefined;
    }

    return { status: response.status, body: json, headers: response.headers, bytes };
  }
}

async function adminClient() {
  const client = new Client('192.0.2.10');
  expect((await client.call('POST', '/api/classroom/admin/login', { password: TEST_ADMIN_PASSWORD })).status).toBe(200);

  return client;
}

function roomBody(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Agentic Code Night',
    leader: 'Michi',
    budgetTotalUsd: 20,
    budgetPersonUsd: 2,
    models: ['anthropic/claude-sonnet-4.5', 'openai/gpt-5-mini'],
    defaultModel: 'openai/gpt-5-mini',
    endsAt: Date.now() + 3 * 60 * 60 * 1000,
    ...overrides,
  };
}

async function createRoom(admin: Client, overrides: Record<string, unknown> = {}) {
  const response = await admin.call('POST', '/api/classroom/admin/rooms', roomBody(overrides));
  expect(response.status).toBe(201);

  return response.body.room as { id: string; slug: string; password: string };
}

async function participant(room: { slug: string; password: string }, name: string, ip = '198.51.100.7') {
  const client = new Client(ip);
  const response = await client.call('POST', '/api/classroom/join', { slug: room.slug, password: room.password, name });
  expect(response.status).toBe(200);

  return client;
}

async function createTask(admin: Client, roomId: string, body: Record<string, unknown>) {
  const response = await admin.call('POST', `/api/classroom/admin/rooms/${roomId}/tasks`, {
    body: 'Baue eine Seite.',
    ...body,
  });
  expect(response.status).toBe(201);

  return response.body.task as { id: string; status: string };
}

const FILES = { 'index.html': { content: '<h1>Hi</h1>', isBinary: false } };

describe('classroom tasks API (FR-17)', () => {
  useClassroomTestEnv({
    AI_PROVIDER: 'openrouter',
    OPENROUTER_BASE_URL: 'http://models.test/api/v1',
    OPEN_ROUTER_API_KEY: 'sk-test',
  });

  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json(MODEL_LIST)),
    );
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('registers every task route', () => {
    expect(manifest.map((route) => route.file).sort()).toEqual(Object.keys(MODULES).sort());
  });

  it('requires an admin session for all admin task routes', async () => {
    const admin = await adminClient();
    const room = await createRoom(admin);
    const task = await createTask(admin, room.id, { title: 'T' });
    const anna = await participant(room, 'Anna');

    const endpoints: Array<[string, string]> = [
      ['GET', `/api/classroom/admin/rooms/${room.id}/tasks`],
      ['POST', `/api/classroom/admin/rooms/${room.id}/tasks`],
      ['GET', `/api/classroom/admin/tasks/${task.id}`],
      ['PATCH', `/api/classroom/admin/tasks/${task.id}`],
      ['DELETE', `/api/classroom/admin/tasks/${task.id}`],
      ['POST', `/api/classroom/admin/tasks/${task.id}/release`],
      ['POST', `/api/classroom/admin/tasks/${task.id}/withdraw`],
      ['POST', `/api/classroom/admin/tasks/${task.id}/images`],
      ['DELETE', '/api/classroom/admin/task-images/abcdefghijklmnop'],
    ];

    for (const [method, path] of endpoints) {
      for (const client of [new Client(), anna]) {
        const response = await client.call(method, path, method === 'GET' || method === 'DELETE' ? undefined : {});
        expect(response.status, `${method} ${path}`).toBe(401);
        expect(response.body.code).toBe('no_admin_session');
      }
    }
  });

  it('runs the full admin lifecycle: create, edit, release, withdraw, delete', async () => {
    const admin = await adminClient();
    const room = await createRoom(admin);

    const created = await createTask(admin, room.id, { title: 'Wetter-App', body: 'Zeile 1\r\nZeile 2' });
    expect(created).toMatchObject({ status: 'draft', body: 'Zeile 1\nZeile 2', images: [], shareCount: 0 });

    const patched = await admin.call('PATCH', `/api/classroom/admin/tasks/${created.id}`, { title: 'Wetter' });
    expect(patched.body.task).toMatchObject({ title: 'Wetter', status: 'draft' });

    let list = await admin.call('GET', `/api/classroom/admin/rooms/${room.id}/tasks`);
    expect(list.body).toMatchObject({ currentTask: null, tasks: [{ id: created.id, title: 'Wetter' }] });
    expect(list.body.marker).toMatch(new RegExp(`^${room.id}\\.\\d+$`));

    const released = await admin.call('POST', `/api/classroom/admin/tasks/${created.id}/release`);
    expect(released.body.task).toMatchObject({ status: 'released', releasedAt: expect.any(Number) });

    list = await admin.call('GET', `/api/classroom/admin/rooms/${room.id}/tasks`);
    expect(list.body.currentTask).toMatchObject({ id: created.id, title: 'Wetter' });

    const withdrawn = await admin.call('POST', `/api/classroom/admin/tasks/${created.id}/withdraw`);
    expect(withdrawn.body.task.status).toBe('draft');

    expect((await admin.call('DELETE', `/api/classroom/admin/tasks/${created.id}`)).body).toEqual({ ok: true });
    expect((await admin.call('GET', `/api/classroom/admin/tasks/${created.id}`)).body).toMatchObject({
      code: 'task_not_found',
      message: 'Aufgabe nicht gefunden.',
    });
    expect((await admin.call('GET', '/api/classroom/admin/rooms/nope/tasks')).status).toBe(404);
  });

  it('validates input and rejects the 21st task in German', async () => {
    const admin = await adminClient();
    const room = await createRoom(admin);

    const longTitle = await admin.call('POST', `/api/classroom/admin/rooms/${room.id}/tasks`, {
      title: 'x'.repeat(81),
      body: 'b',
    });
    expect(longTitle.status).toBe(400);
    expect(longTitle.body).toMatchObject({ code: 'invalid_input', field: 'title' });

    const noBody = await admin.call('POST', `/api/classroom/admin/rooms/${room.id}/tasks`, { title: 't', body: '' });
    expect(noBody.body.field).toBe('body');

    for (let i = 0; i < TASK_LIMITS.tasksPerRoom; i++) {
      await createTask(admin, room.id, { title: `Aufgabe ${i + 1}` });
    }

    const tooMany = await admin.call('POST', `/api/classroom/admin/rooms/${room.id}/tasks`, { title: '21', body: 'b' });
    expect(tooMany.status).toBe(409);
    expect(tooMany.body).toMatchObject({ code: 'task_limit', message: 'Ein Raum kann höchstens 20 Aufgaben haben.' });
  });

  it('creates a room with the largest valid task list, also in 4-byte characters (duplicate flow)', async () => {
    const admin = await adminClient();
    const emoji = '\u{1F680}';

    const list = Array.from({ length: TASK_LIMITS.tasksPerRoom }, () => ({
      title: emoji.repeat(TASK_LIMITS.titleMaxChars),
      body: emoji.repeat(TASK_LIMITS.bodyMaxChars),
    }));

    const payload = roomBody({ tasks: list });

    expect(new TextEncoder().encode(JSON.stringify(payload)).byteLength).toBeGreaterThan(256 * 1024);

    const response = await admin.call('POST', '/api/classroom/admin/rooms', payload);
    expect(response.status).toBe(201);

    const created = await admin.call('GET', `/api/classroom/admin/rooms/${response.body.room.id}/tasks`);
    expect(created.body.tasks).toHaveLength(TASK_LIMITS.tasksPerRoom);
  });

  it('uploads images as raw bytes, checked by magic bytes, size and count', async () => {
    const admin = await adminClient();
    const room = await createRoom(admin);
    const task = await createTask(admin, room.id, { title: 'Bilder' });
    const url = `/api/classroom/admin/tasks/${task.id}/images`;

    const fake = await admin.call('POST', url, new TextEncoder().encode('kein Bild, nur image.png genannt'), {
      'content-type': 'image/png',
    });
    expect(fake.status).toBe(415);
    expect(fake.body).toMatchObject({
      code: 'image_type',
      message: 'Erlaubt sind nur Bilder im Format PNG, JPG oder WebP.',
    });

    const big = new Uint8Array(TASK_LIMITS.imageMaxBytes + 1);
    big.set(PNG);

    const tooLarge = await admin.call('POST', url, big, { 'content-type': 'image/png' });
    expect(tooLarge.status).toBe(413);
    expect(tooLarge.body).toMatchObject({ code: 'image_too_large', message: 'Das Bild ist zu groß (max. 3 MB).' });

    const empty = await admin.call('POST', url, new Uint8Array());
    expect(empty.body.code).toBe('image_missing');

    const png = await admin.call('POST', url, PNG, { 'content-type': 'application/octet-stream' });
    expect(png.status).toBe(201);
    expect(png.body.image).toMatchObject({ mime: 'image/png', sizeBytes: PNG.byteLength });
    expect(png.body.image.url).toBe(`/api/classroom/task-images/${png.body.image.id}`);

    // A JPEG sent as "image/png" is stored as what it really is.
    expect((await admin.call('POST', url, JPEG, { 'content-type': 'image/png' })).body.image.mime).toBe('image/jpeg');
    expect((await admin.call('POST', url, WEBP)).body.image.mime).toBe('image/webp');

    const fourth = await admin.call('POST', url, PNG);
    expect(fourth.status).toBe(409);
    expect(fourth.body).toMatchObject({ code: 'image_limit', message: 'Eine Aufgabe kann höchstens 3 Bilder haben.' });

    const imageUrl = `/api/classroom/admin/task-images/${png.body.image.id}`;
    expect((await admin.call('DELETE', imageUrl)).body).toEqual({ ok: true });
    expect((await admin.call('DELETE', imageUrl)).status).toBe(404);
    expect((await admin.call('POST', '/api/classroom/admin/tasks/nope/images', PNG)).status).toBe(404);
  });

  it('shows participants only released tasks, newest first, and never drafts (also not via images)', async () => {
    const admin = await adminClient();
    const room = await createRoom(admin);
    const anna = await participant(room, 'Anna');

    const draft = await createTask(admin, room.id, { title: 'Geheimer Entwurf' });
    const draftImage = (await admin.call('POST', `/api/classroom/admin/tasks/${draft.id}/images`, PNG)).body.image;

    let list = await anna.call('GET', '/api/classroom/tasks');
    expect(list.status).toBe(200);
    expect(list.body).toMatchObject({ changed: true, tasks: [], currentTaskId: null });
    expect(JSON.stringify(list.body)).not.toContain('Geheim');

    expect((await anna.call('GET', draftImage.url)).status).toBe(404);
    expect((await admin.call('GET', draftImage.url)).status).toBe(200);

    const first = await createTask(admin, room.id, { title: 'Erste' });
    const second = await createTask(admin, room.id, { title: 'Zweite' });
    await admin.call('POST', `/api/classroom/admin/tasks/${first.id}/release`);
    await admin.call('POST', `/api/classroom/admin/tasks/${second.id}/release`);

    list = await anna.call('GET', '/api/classroom/tasks');
    expect(list.body.tasks.map((task: { title: string }) => task.title)).toEqual(['Zweite', 'Erste']);
    expect(list.body.currentTaskId).toBe(second.id);
    expect(list.body.tasks[0]).not.toHaveProperty('status');
    expect(JSON.stringify(list.body)).not.toContain('Geheim');
    expect(list.headers.get('cache-control')).toBe('private, no-cache');

    await admin.call('POST', `/api/classroom/admin/tasks/${second.id}/withdraw`);
    list = await anna.call('GET', '/api/classroom/tasks');
    expect(list.body.tasks.map((task: { title: string }) => task.title)).toEqual(['Erste']);
    expect(list.body.currentTaskId).toBe(first.id);

    expect((await new Client().call('GET', '/api/classroom/tasks')).status).toBe(401);
  });

  it('answers polling cheaply with the marker and ETag', async () => {
    const admin = await adminClient();
    const room = await createRoom(admin);
    const anna = await participant(room, 'Anna');

    const first = await anna.call('GET', '/api/classroom/tasks');
    const { marker } = first.body;

    const same = await anna.call('GET', `/api/classroom/tasks?since=${encodeURIComponent(marker)}`);
    expect(same.body).toEqual({ changed: false, marker });

    const notModified = await anna.call('GET', '/api/classroom/tasks', undefined, {
      'if-none-match': first.headers.get('etag')!,
    });
    expect(notModified.status).toBe(304);

    const task = await createTask(admin, room.id, { title: 'Neu', startReleased: true });

    const changed = await anna.call('GET', `/api/classroom/tasks?since=${encodeURIComponent(marker)}`);
    expect(changed.body.changed).toBe(true);
    expect(changed.body.marker).not.toBe(marker);
    expect(changed.body.tasks.map((entry: { id: string }) => entry.id)).toEqual([task.id]);

    // Another room never shares a marker or ETag with this one.
    const other = await createRoom(admin, { name: 'Anderer Raum' });
    const ben = await participant(other, 'Ben', '198.51.100.8');
    expect((await ben.call('GET', '/api/classroom/tasks')).body.marker).not.toBe(changed.body.marker);
  });

  it('serves images of released tasks only to members of the room and admins, never cached publicly', async () => {
    const admin = await adminClient();
    const room = await createRoom(admin);
    const other = await createRoom(admin, { name: 'Zweiter Raum' });
    const anna = await participant(room, 'Anna');
    const ben = await participant(other, 'Ben', '198.51.100.8');

    const task = await createTask(admin, room.id, { title: 'Mit Bild', startReleased: true });
    const image = (await admin.call('POST', `/api/classroom/admin/tasks/${task.id}/images`, PNG)).body.image;

    const ok = await anna.call('GET', image.url);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toBe('image/png');
    expect(ok.headers.get('x-content-type-options')).toBe('nosniff');
    expect(ok.headers.get('cache-control')).toBe('private, no-cache');
    expect(Buffer.from(ok.bytes)).toEqual(Buffer.from(PNG));

    const revalidated = await anna.call('GET', image.url, undefined, { 'if-none-match': ok.headers.get('etag')! });
    expect(revalidated.status).toBe(304);

    expect((await ben.call('GET', image.url)).status).toBe(404);
    expect((await ben.call('GET', image.url, undefined, { 'if-none-match': ok.headers.get('etag')! })).status).toBe(
      404,
    );
    expect((await new Client().call('GET', image.url)).status).toBe(401);
    expect((await admin.call('GET', image.url)).status).toBe(200);

    await admin.call('POST', `/api/classroom/admin/tasks/${task.id}/withdraw`);
    expect((await anna.call('GET', image.url)).status).toBe(404);
  });

  it('a task released at start is visible right after joining a new room', async () => {
    const admin = await adminClient();

    const room = await createRoom(admin, {
      tasks: [
        { title: 'Los geht es', body: 'Erste Aufgabe', startReleased: true },
        { title: 'Später', body: 'Zweite Aufgabe' },
      ],
    });

    const anna = await participant(room, 'Anna');
    const list = await anna.call('GET', '/api/classroom/tasks');

    expect(list.body.tasks.map((task: { title: string }) => task.title)).toEqual(['Los geht es']);

    const invalid = await admin.call(
      'POST',
      '/api/classroom/admin/rooms',
      roomBody({ tasks: [{ title: '', body: 'b' }] }),
    );
    expect(invalid.status).toBe(400);
    expect(invalid.body.field).toBe('title');
  });

  it('assigns shares to tasks of the own room only and filters the gallery', async () => {
    const admin = await adminClient();
    const room = await createRoom(admin);
    const other = await createRoom(admin, { name: 'Fremder Raum' });
    const anna = await participant(room, 'Anna');

    const task = await createTask(admin, room.id, { title: 'Aufgabe 2', startReleased: true });
    const foreign = await createTask(admin, other.id, { title: 'Fremd', startReleased: true });

    const assigned = await anna.call('POST', '/api/classroom/share', { title: 'Mit', files: FILES, taskId: task.id });
    expect(assigned.status).toBe(201);
    expect(assigned.body.taskId).toBe(task.id);

    const crossRoom = await anna.call('POST', '/api/classroom/share', {
      title: 'Fremd',
      files: FILES,
      taskId: foreign.id,
    });
    expect(crossRoom.status).toBe(201);
    expect(crossRoom.body.taskId).toBeNull();

    const without = await anna.call('POST', '/api/classroom/share', { title: 'Ohne', files: FILES });
    expect(without.body.taskId).toBeNull();

    const all = await admin.call('GET', `/api/classroom/admin/rooms/${room.id}/shares`);
    expect(
      all.body.shares.map((entry: { title: string; taskTitle: string | null }) => [entry.title, entry.taskTitle]),
    ).toEqual([
      ['Ohne', null],
      ['Fremd', null],
      ['Mit', 'Aufgabe 2'],
    ]);

    const byTask = await admin.call('GET', `/api/classroom/admin/rooms/${room.id}/shares?task=${task.id}`);
    expect(byTask.body.shares.map((entry: { title: string }) => entry.title)).toEqual(['Mit']);

    const none = await admin.call('GET', `/api/classroom/admin/rooms/${room.id}/shares?task=none`);
    expect(none.body.shares.map((entry: { title: string }) => entry.title)).toEqual(['Ohne', 'Fremd']);

    // Public links never show tasks.
    const publicView = await new Client('203.0.113.5').call('GET', `/api/classroom/share/${assigned.body.id}`);
    expect(publicView.status).toBe(200);
    expect(JSON.stringify(publicView.body)).not.toMatch(/task|Aufgabe 2/i);

    // Deleting the task moves its shares to "without task".
    await admin.call('DELETE', `/api/classroom/admin/tasks/${task.id}`);

    const afterDelete = await admin.call('GET', `/api/classroom/admin/rooms/${room.id}/shares?task=none`);
    expect(afterDelete.body.shares).toHaveLength(3);
  });

  it('duplicating a room copies its tasks; deleting a room makes its images 404', async () => {
    const admin = await adminClient();
    const room = await createRoom(admin);
    const start = await createTask(admin, room.id, { title: 'Start', startReleased: true });
    await createTask(admin, room.id, { title: 'Entwurf' });

    const image = (await admin.call('POST', `/api/classroom/admin/tasks/${start.id}/images`, PNG)).body.image;

    const copy = await admin.call('POST', `/api/classroom/admin/rooms/${room.id}/duplicate`);
    expect(copy.status).toBe(201);

    const copied = await admin.call('GET', `/api/classroom/admin/rooms/${copy.body.room.id}/tasks`);
    expect(copied.body.tasks.map((task: { title: string; status: string }) => [task.title, task.status])).toEqual([
      ['Start', 'released'],
      ['Entwurf', 'draft'],
    ]);
    expect(copied.body.tasks[0].images).toHaveLength(1);

    expect((await admin.call('DELETE', `/api/classroom/admin/rooms/${room.id}`)).status).toBe(200);
    expect((await admin.call('GET', image.url)).status).toBe(404);
    expect((await admin.call('GET', copied.body.tasks[0].images[0].url)).status).toBe(200);
  });

  describe('start templates (FR-19)', () => {
    const TEMPLATE_FILES = {
      'package.json': { content: '{"scripts":{"dev":"vite"}}', isBinary: false },
      'src/main.js': { content: 'console.log(1)', isBinary: false },
    };

    async function prepRoomShare(admin: Client) {
      const prep = await createRoom(admin, { name: 'Vorbereitung' });
      const author = await participant(prep, 'Mia', '198.51.100.20');
      const shared = await author.call('POST', '/api/classroom/share', { title: 'Grundgerüst', files: TEMPLATE_FILES });
      expect(shared.status).toBe(201);

      return shared.body.id as string;
    }

    it('copies a share of another room as template; only members get it for released tasks', async () => {
      const admin = await adminClient();
      const shareId = await prepRoomShare(admin);
      const room = await createRoom(admin);
      const other = await createRoom(admin, { name: 'Fremder Raum' });
      const anna = await participant(room, 'Anna');
      const ben = await participant(other, 'Ben', '198.51.100.8');

      const picker = await admin.call('GET', '/api/classroom/admin/shares');
      expect(picker.body.shares).toEqual([expect.objectContaining({ id: shareId, roomName: 'Vorbereitung' })]);
      expect(picker.body.shares[0]).not.toHaveProperty('files');

      const task = await createTask(admin, room.id, { title: 'Mit Vorlage' });
      const set = await admin.call('POST', `/api/classroom/admin/tasks/${task.id}/template`, { shareId });
      expect(set.status).toBe(200);
      expect(set.body.task.template).toMatchObject({
        title: 'Grundgerüst',
        fileCount: 2,
        sizeBytes: expect.any(Number),
      });

      const url = `/api/classroom/tasks/${task.id}/template`;

      // Draft: not found, also for members.
      const draft = await anna.call('GET', url);
      expect(draft.status).toBe(404);
      expect(draft.body).toMatchObject({ code: 'template_not_found', message: 'Vorlage nicht gefunden.' });

      await admin.call('POST', `/api/classroom/admin/tasks/${task.id}/release`);

      const list = await anna.call('GET', '/api/classroom/tasks');
      expect(list.body.tasks[0]).toMatchObject({ id: task.id, hasTemplate: true });

      const ok = await anna.call('GET', url);
      expect(ok.status).toBe(200);
      expect(ok.body).toEqual({ title: 'Grundgerüst', files: TEMPLATE_FILES });
      expect(ok.headers.get('cache-control')).toBe('private, no-store');

      expect((await ben.call('GET', url)).status).toBe(404);
      expect((await new Client().call('GET', url)).status).toBe(401);

      // Participants cannot set or remove templates, and cannot list all shares.
      expect((await anna.call('POST', `/api/classroom/admin/tasks/${task.id}/template`, { shareId })).status).toBe(401);
      expect((await anna.call('DELETE', `/api/classroom/admin/tasks/${task.id}/template`)).status).toBe(401);
      expect((await anna.call('GET', '/api/classroom/admin/shares')).status).toBe(401);

      await admin.call('POST', `/api/classroom/admin/tasks/${task.id}/withdraw`);
      expect((await anna.call('GET', url)).status).toBe(404);
    });

    it('keeps the template when the share is deleted; replace, remove and the size limit work', async () => {
      const admin = await adminClient();
      const shareId = await prepRoomShare(admin);
      const room = await createRoom(admin);
      const anna = await participant(room, 'Anna');
      const task = await createTask(admin, room.id, { title: 'Start', startReleased: true });
      const templatePath = `/api/classroom/admin/tasks/${task.id}/template`;

      await admin.call('POST', templatePath, { shareId });
      expect((await admin.call('DELETE', `/api/classroom/admin/shares/${shareId}`)).status).toBe(200);

      const afterDelete = await anna.call('GET', `/api/classroom/tasks/${task.id}/template`);
      expect(afterDelete.status).toBe(200);
      expect(afterDelete.body.files).toEqual(TEMPLATE_FILES);

      // The deleted share cannot be assigned again; the template stays.
      const gone = await admin.call('POST', templatePath, { shareId });
      expect(gone.status).toBe(404);
      expect(gone.body.message).toBe('Geteiltes Projekt nicht gefunden.');

      const replacement = await anna.call('POST', '/api/classroom/share', { title: 'Neu', files: FILES });
      const replaced = await admin.call('POST', templatePath, { shareId: replacement.body.id });
      expect(replaced.body.task.template).toMatchObject({ title: 'Neu', fileCount: 1 });
      expect((await anna.call('GET', `/api/classroom/tasks/${task.id}/template`)).body.files).toEqual(FILES);

      const removed = await admin.call('DELETE', templatePath);
      expect(removed.body.task.template).toBeNull();
      expect((await anna.call('GET', `/api/classroom/tasks/${task.id}/template`)).status).toBe(404);
      expect((await anna.call('GET', '/api/classroom/tasks')).body.tasks[0].hasTemplate).toBe(false);

      // Same limit as sharing: a share above the current limit is rejected.
      process.env.SHARE_MAX_BYTES = '10';

      try {
        const tooLarge = await admin.call('POST', templatePath, { shareId: replacement.body.id });
        expect(tooLarge.status).toBe(413);
      } finally {
        delete process.env.SHARE_MAX_BYTES;
      }
    });

    it('duplicating a room copies the templates, on the server and via fromTaskId', async () => {
      const admin = await adminClient();
      const shareId = await prepRoomShare(admin);
      const room = await createRoom(admin);
      const task = await createTask(admin, room.id, { title: 'Start', startReleased: true });
      await admin.call('POST', `/api/classroom/admin/tasks/${task.id}/template`, { shareId });

      const copy = await admin.call('POST', `/api/classroom/admin/rooms/${room.id}/duplicate`);
      const copied = await admin.call('GET', `/api/classroom/admin/rooms/${copy.body.room.id}/tasks`);
      expect(copied.body.tasks[0].template).toMatchObject({ title: 'Grundgerüst', fileCount: 2 });

      // Client-side duplicate: the new task copies the template of the source task.
      const target = await createRoom(admin, { name: 'Kopie per Formular' });
      const targetTask = await createTask(admin, target.id, { title: 'Start', startReleased: true });

      const fromTask = await admin.call('POST', `/api/classroom/admin/tasks/${targetTask.id}/template`, {
        fromTaskId: task.id,
      });
      expect(fromTask.body.task.template).toMatchObject({ title: 'Grundgerüst', fileCount: 2 });

      const noTemplate = await createTask(admin, target.id, { title: 'Ohne' });

      const missing = await admin.call('POST', `/api/classroom/admin/tasks/${targetTask.id}/template`, {
        fromTaskId: noTemplate.id,
      });
      expect(missing.status).toBe(404);

      // Deleting the source room leaves the copies intact.
      await admin.call('DELETE', `/api/classroom/admin/rooms/${room.id}`);

      const ben = await participant(target, 'Ben', '198.51.100.8');
      const files = await ben.call('GET', `/api/classroom/tasks/${targetTask.id}/template`);
      expect(files.body.files).toEqual(TEMPLATE_FILES);
    });
  });
});
