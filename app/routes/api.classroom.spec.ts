import { createStaticHandler, RouterContextProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as adminLogin from './api.classroom.admin.login';
import * as adminLogout from './api.classroom.admin.logout';
import * as adminModels from './api.classroom.admin.models';
import * as adminOverview from './api.classroom.admin.overview';
import * as adminRooms from './api.classroom.admin.rooms';
import * as adminRoom from './api.classroom.admin.rooms.$id';
import * as adminRoomClose from './api.classroom.admin.rooms.$id.close';
import * as adminRoomDuplicate from './api.classroom.admin.rooms.$id.duplicate';
import * as adminRoomJoin from './api.classroom.admin.rooms.$id.join';
import * as adminRoomPassword from './api.classroom.admin.rooms.$id.password';
import * as adminRoomShares from './api.classroom.admin.rooms.$id.shares';
import * as adminRoomUsage from './api.classroom.admin.rooms.$id.usage';
import * as adminShare from './api.classroom.admin.shares.$id';
import * as join from './api.classroom.join';
import * as leave from './api.classroom.leave';
import * as me from './api.classroom.me';
import * as share from './api.classroom.share';
import * as shareGet from './api.classroom.share.$id';
import * as health from './api.health';
import { recordUsage } from '~/lib/.server/classroom/budget';
import { getDb } from '~/lib/.server/classroom/db';
import { TEST_ADMIN_PASSWORD, useClassroomTestEnv } from '~/lib/.server/classroom/test-helpers';
import routes from '~/routes';

type RouteModule = { loader?: (args: any) => Promise<Response>; action?: (args: any) => Promise<Response> };

const MODULES: Record<string, RouteModule> = {
  'routes/api.classroom.join.ts': join,
  'routes/api.classroom.leave.ts': leave,
  'routes/api.classroom.me.ts': me,
  'routes/api.classroom.share.ts': share,
  'routes/api.classroom.share.$id.ts': shareGet,
  'routes/api.classroom.admin.login.ts': adminLogin,
  'routes/api.classroom.admin.logout.ts': adminLogout,
  'routes/api.classroom.admin.models.ts': adminModels,
  'routes/api.classroom.admin.overview.ts': adminOverview,
  'routes/api.classroom.admin.rooms.ts': adminRooms,
  'routes/api.classroom.admin.rooms.$id.ts': adminRoom,
  'routes/api.classroom.admin.rooms.$id.close.ts': adminRoomClose,
  'routes/api.classroom.admin.rooms.$id.duplicate.ts': adminRoomDuplicate,
  'routes/api.classroom.admin.rooms.$id.password.ts': adminRoomPassword,
  'routes/api.classroom.admin.rooms.$id.usage.ts': adminRoomUsage,
  'routes/api.classroom.admin.rooms.$id.shares.ts': adminRoomShares,
  'routes/api.classroom.admin.rooms.$id.join.ts': adminRoomJoin,
  'routes/api.classroom.admin.shares.$id.ts': adminShare,
  'routes/api.health.ts': health,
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
    },
    { id: 'openai/gpt-5-mini', name: 'GPT-5 mini', pricing: { prompt: '0.00000025', completion: '0.000002' } },
  ],
};

const upstream = vi.fn<typeof fetch>();

class Client {
  readonly cookies = new Map<string, string>();

  constructor(readonly ip = '198.51.100.1') {}

  async call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const requestHeaders = new Headers(headers);

    if (this.cookies.size > 0) {
      requestHeaders.set('cookie', [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; '));
    }

    if (body !== undefined) {
      requestHeaders.set('content-type', 'application/json');
    }

    const request = new Request(`http://localhost${path}`, {
      method,
      headers: requestHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    const requestContext = Object.assign(new RouterContextProvider(), { clientAddress: this.ip, cloudflare: {} });
    const response = (await queryRoute(request, { requestContext })) as Response;

    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(';');
      const [name, ...rest] = pair.split('=');

      if (/Max-Age=0/.test(cookie)) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, rest.join('='));
      }
    }

    const text = await response.text();

    let json: any;

    try {
      json = text ? JSON.parse(text) : undefined;
    } catch {
      json = text;
    }

    return { status: response.status, body: json, headers: response.headers };
  }
}

async function adminClient() {
  const client = new Client('192.0.2.10');
  const response = await client.call('POST', '/api/classroom/admin/login', { password: TEST_ADMIN_PASSWORD });
  expect(response.status).toBe(200);

  return client;
}

function roomBody(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Agentic Code Night',
    leader: 'Michi',
    budgetTotalUsd: 20,
    budgetPersonUsd: 2,
    models: [{ id: 'anthropic/claude-sonnet-4.5', description: 'stark' }, 'openai/gpt-5-mini'],
    defaultModel: 'openai/gpt-5-mini',
    endsAt: Date.now() + 3 * 60 * 60 * 1000,
    ...overrides,
  };
}

async function createRoom(admin: Client, overrides: Record<string, unknown> = {}) {
  const response = await admin.call('POST', '/api/classroom/admin/rooms', roomBody(overrides));
  expect(response.status).toBe(201);

  return response.body.room as { id: string; slug: string; password: string; name: string; joinUrl: string };
}

async function joinAs(client: Client, room: { slug: string }, name: string, password: string) {
  return client.call('POST', '/api/classroom/join', { slug: room.slug, password, name });
}

function chargeParticipant(roomId: string, participantId: string, costUsd: number) {
  recordUsage({
    roomId,
    participantId,
    model: 'openai/gpt-5-mini',
    kind: 'chat',
    inputTokens: 100,
    outputTokens: 50,
    costUsd,
    costSource: 'openrouter',
    status: 'ok',
  });
}

describe('classroom API', () => {
  useClassroomTestEnv({
    AI_PROVIDER: 'openrouter',
    OPENROUTER_BASE_URL: 'http://models.test/api/v1',
    OPEN_ROUTER_API_KEY: 'sk-test',
    MONTHLY_BUDGET_USD: '50',
  });

  beforeEach(() => {
    upstream.mockReset();
    upstream.mockImplementation(async () => Response.json(MODEL_LIST));
    vi.stubGlobal('fetch', upstream);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('registers every classroom API in the route manifest', () => {
    expect(manifest.map((route) => route.file).sort()).toEqual(Object.keys(MODULES).sort());
  });

  describe('admin authentication (FR-03)', () => {
    const ADMIN_ENDPOINTS: Array<[string, string]> = [
      ['POST', '/api/classroom/admin/logout'],
      ['GET', '/api/classroom/admin/models'],
      ['GET', '/api/classroom/admin/overview'],
      ['GET', '/api/classroom/admin/rooms'],
      ['POST', '/api/classroom/admin/rooms'],
      ['GET', '/api/classroom/admin/rooms/ROOM'],
      ['PATCH', '/api/classroom/admin/rooms/ROOM'],
      ['DELETE', '/api/classroom/admin/rooms/ROOM'],
      ['POST', '/api/classroom/admin/rooms/ROOM/close'],
      ['POST', '/api/classroom/admin/rooms/ROOM/duplicate'],
      ['POST', '/api/classroom/admin/rooms/ROOM/password'],
      ['GET', '/api/classroom/admin/rooms/ROOM/usage'],
      ['GET', '/api/classroom/admin/rooms/ROOM/shares'],
      ['POST', '/api/classroom/admin/rooms/ROOM/join'],
      ['DELETE', '/api/classroom/admin/shares/SHARE'],
    ];

    it('rejects every admin endpoint without a valid admin session', async () => {
      const admin = await adminClient();
      const room = await createRoom(admin);
      const participant = new Client();
      expect((await joinAs(participant, room, 'Anna', room.password)).status).toBe(200);

      /* A participant cookie copied into cr_admin must not work either. */
      const forged = new Client();
      forged.cookies.set('cr_admin', participant.cookies.get('cr_part')!);

      for (const client of [new Client(), participant, forged]) {
        for (const [method, template] of ADMIN_ENDPOINTS) {
          const path = template.replace('ROOM', room.id).replace('SHARE', 'abcdefghijklmnopqrstuv');
          const response = await client.call(method, path, method === 'GET' || method === 'DELETE' ? undefined : {});

          expect(response.status, `${method} ${path}`).toBe(401);
          expect(response.body).toMatchObject({
            error: true,
            code: 'no_admin_session',
            message: 'Bitte melde dich als Admin an.',
          });
        }
      }

      expect((await admin.call('GET', `/api/classroom/admin/rooms/${room.id}`)).status).toBe(200);
    });

    it('rejects wrong admin passwords, blocks the guessing client, and lets another client in', async () => {
      const client = new Client('203.0.113.5');

      for (let i = 0; i < 5; i++) {
        const response = await client.call('POST', '/api/classroom/admin/login', { password: 'falsch' });
        expect(response.status).toBe(401);
        expect(response.body.code).toBe('wrong_password');
      }

      const locked = await client.call('POST', '/api/classroom/admin/login', { password: 'falsch' });
      expect(locked.status).toBe(429);
      expect(locked.body.code).toBe('rate_limited');
      expect(locked.headers.get('Retry-After')).toBeTruthy();
      expect(client.cookies.has('cr_admin')).toBe(false);

      // The blocked client is stopped before the password check, so it cannot keep guessing.
      const stillBlocked = await client.call('POST', '/api/classroom/admin/login', { password: TEST_ADMIN_PASSWORD });
      expect(stillBlocked.status).toBe(429);
      expect(client.cookies.has('cr_admin')).toBe(false);

      // Other people's failures never block the real admin on another address.
      const admin = new Client('198.51.100.20');
      const ok = await admin.call('POST', '/api/classroom/admin/login', { password: TEST_ADMIN_PASSWORD });
      expect(ok.status).toBe(200);
      expect(admin.cookies.has('cr_admin')).toBe(true);
    });

    it('disables admin login without ADMIN_PASSWORD', async () => {
      vi.stubEnv('ADMIN_PASSWORD', '');

      const response = await new Client().call('POST', '/api/classroom/admin/login', { password: '' });
      expect(response.status).toBe(503);
      expect(response.body.code).toBe('admin_disabled');
    });

    it('logs out', async () => {
      const admin = await adminClient();
      expect((await admin.call('POST', '/api/classroom/admin/logout', {})).status).toBe(200);
      expect((await admin.call('GET', '/api/classroom/admin/overview')).status).toBe(401);
    });
  });

  describe('rooms (FR-04, FR-05)', () => {
    it('creates a room with password, link and labels from the model list', async () => {
      const admin = await adminClient();
      const room = await createRoom(admin);

      expect(room.password).toMatch(/^[a-z]+-\d{4}-[a-z]+$/);
      expect(room.joinUrl).toBe(`http://localhost/r/${room.slug}`);
      expect(room).toMatchObject({
        status: 'active',
        models: [
          { id: 'anthropic/claude-sonnet-4.5', label: 'Claude Sonnet 4.5', description: 'stark' },
          { id: 'openai/gpt-5-mini', label: 'GPT-5 mini', description: '' },
        ],
      });

      const list = await admin.call('GET', '/api/classroom/admin/rooms');
      expect(list.body.rooms).toHaveLength(1);
      expect(list.body.rooms[0].password).toBeUndefined();
    });

    it.each([
      [{ name: '' }, 'name'],
      [{ budgetTotalUsd: 0 }, 'budgetTotalUsd'],
      [{ budgetPersonUsd: 25 }, 'budgetPersonUsd'],
      [{ models: [] }, 'models'],
      [{ models: ['made/up-model'] }, 'models'],
      [{ defaultModel: 'made/up-model' }, 'defaultModel'],
      [{ endsAt: Date.now() - 60_000 }, 'endsAt'],
    ])('validates %o', async (overrides, field) => {
      const admin = await adminClient();
      const response = await admin.call('POST', '/api/classroom/admin/rooms', roomBody(overrides));

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ error: true, code: 'invalid_input', field });
      expect(typeof response.body.message).toBe('string');
    });

    it('reports a German error when the model list is unavailable', async () => {
      upstream.mockImplementation(async () => new Response('down', { status: 502 }));

      const admin = await adminClient();
      const models = await admin.call('GET', '/api/classroom/admin/models');
      expect(models.status).toBe(503);
      expect(models.body.code).toBe('models_unavailable');
      expect(models.body.message).toContain('Modellliste');

      expect((await admin.call('POST', '/api/classroom/admin/rooms', roomBody())).status).toBe(503);
    });

    it('lists backend models with prices per million tokens and caches them', async () => {
      const admin = await adminClient();
      const first = await admin.call('GET', '/api/classroom/admin/models');

      expect(first.body.models).toEqual([
        { id: 'anthropic/claude-sonnet-4.5', name: 'Claude Sonnet 4.5', inputPerMTok: 3, outputPerMTok: 15 },
        { id: 'openai/gpt-5-mini', name: 'GPT-5 mini', inputPerMTok: 0.25, outputPerMTok: 2 },
      ]);
      await admin.call('GET', '/api/classroom/admin/models');
      expect(upstream).toHaveBeenCalledTimes(1);
      expect(String(upstream.mock.calls[0][0])).toBe('http://models.test/api/v1/models');
    });

    it('updates fields and validates patches', async () => {
      const admin = await adminClient();
      const room = await createRoom(admin);

      const renamed = await admin.call('PATCH', `/api/classroom/admin/rooms/${room.id}`, { name: 'Neuer Name' });
      expect(renamed.status).toBe(200);
      expect(renamed.body.room.name).toBe('Neuer Name');

      const tooHigh = await admin.call('PATCH', `/api/classroom/admin/rooms/${room.id}`, { budgetPersonUsd: 100 });
      expect(tooHigh.status).toBe(400);
      expect(tooHigh.body.field).toBe('budgetPersonUsd');

      const past = await admin.call('PATCH', `/api/classroom/admin/rooms/${room.id}`, { endsAt: Date.now() - 1 });
      expect(past.body.field).toBe('endsAt');

      expect((await admin.call('PATCH', '/api/classroom/admin/rooms/missing', { name: 'x' })).status).toBe(404);
    });

    it('duplicates with a new password and link; the old password fails', async () => {
      const admin = await adminClient();
      const room = await createRoom(admin);
      const copy = (await admin.call('POST', `/api/classroom/admin/rooms/${room.id}/duplicate`, {})).body.room;

      expect(copy.id).not.toBe(room.id);
      expect(copy.slug).not.toBe(room.slug);
      expect(copy.password).not.toBe(room.password);
      expect(copy.models).toEqual((await admin.call('GET', `/api/classroom/admin/rooms/${room.id}`)).body.room.models);

      const oldPassword = await joinAs(new Client(), copy, 'Anna', room.password);
      expect(oldPassword.status).toBe(401);
      expect(oldPassword.body.code).toBe('wrong_password');

      const otherRoom = await joinAs(new Client(), room, 'Anna', copy.password);
      expect(otherRoom.status).toBe(401);

      expect((await joinAs(new Client(), copy, 'Anna', copy.password)).status).toBe(200);
    });

    it('regenerates the room password', async () => {
      const admin = await adminClient();
      const room = await createRoom(admin);
      const response = await admin.call('POST', `/api/classroom/admin/rooms/${room.id}/password`);

      expect(response.status).toBe(200);
      expect(response.body.password).not.toBe(room.password);
      expect((await joinAs(new Client(), room, 'Anna', room.password)).status).toBe(401);
      expect((await joinAs(new Client(), room, 'Anna', response.body.password)).status).toBe(200);

      const set = await admin.call('POST', `/api/classroom/admin/rooms/${room.id}/password`, {
        password: 'unser-kurs',
      });
      expect(set.body.password).toBe('unser-kurs');
    });

    it('closes a room: no join, no share, links stay visible', async () => {
      const admin = await adminClient();
      const room = await createRoom(admin);
      const anna = new Client();
      await joinAs(anna, room, 'Anna', room.password);

      const shared = await anna.call('POST', '/api/classroom/share', {
        title: 'Vorher',
        files: { 'index.html': { content: '<p>hi</p>', isBinary: false } },
      });
      expect(shared.status).toBe(201);

      const closed = await admin.call('POST', `/api/classroom/admin/rooms/${room.id}/close`);
      expect(closed.body.room.status).toBe('closed');
      expect(closed.body.room.deleteAt).toBeGreaterThan(Date.now());

      const lateJoin = await joinAs(new Client(), room, 'Ben', room.password);
      expect(lateJoin.status).toBe(403);
      expect(lateJoin.body).toMatchObject({
        code: 'room_closed',
        message: 'Der Raum ist geschlossen. Frag die Leitung nach einem neuen Link.',
      });

      const lateShare = await anna.call('POST', '/api/classroom/share', {
        title: 'Nachher',
        files: { 'index.html': { content: 'x', isBinary: false } },
      });
      expect(lateShare.status).toBe(403);

      expect((await new Client().call('GET', `/api/classroom/share/${shared.body.id}`)).status).toBe(200);
      expect((await anna.call('GET', '/api/classroom/me')).body.room.status).toBe('closed');
    });

    it('deletes a room with participants, usage and shares; monthly spend stays', async () => {
      const admin = await adminClient();
      const room = await createRoom(admin);
      const anna = new Client();
      await joinAs(anna, room, 'Anna', room.password);

      const meBefore = await anna.call('GET', '/api/classroom/me');
      chargeParticipant(room.id, meBefore.body.participant.id, 1.25);

      const shared = await anna.call('POST', '/api/classroom/share', {
        title: 'Projekt',
        files: { 'index.html': { content: '<p>hi</p>', isBinary: false } },
      });

      expect((await admin.call('DELETE', `/api/classroom/admin/rooms/${room.id}`)).status).toBe(200);

      const db = getDb();
      const count = (table: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
      expect([count('rooms'), count('participants'), count('usage'), count('shares')]).toEqual([0, 0, 0, 0]);

      expect((await new Client().call('GET', `/api/classroom/share/${shared.body.id}`)).status).toBe(404);
      expect((await anna.call('GET', '/api/classroom/me')).body).toEqual({ mode: 'anonymous' });
      expect((await admin.call('GET', `/api/classroom/admin/rooms/${room.id}`)).status).toBe(404);

      const overview = await admin.call('GET', '/api/classroom/admin/overview');
      expect(overview.body.global.spent).toBeCloseTo(1.25);
      expect(overview.body.global.limit).toBe(50);
      expect(overview.body.rooms).toEqual([]);
    });
  });

  describe('join (FR-07)', () => {
    it('joins with the right password and survives a reload', async () => {
      const admin = await adminClient();
      const room = await createRoom(admin);
      const anna = new Client();

      const response = await joinAs(anna, room, 'Anna', room.password);
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ ok: true, roomName: room.name });
      expect(anna.cookies.has('cr_part')).toBe(true);

      const meResponse = await anna.call('GET', '/api/classroom/me');
      expect(meResponse.body).toMatchObject({
        mode: 'participant',
        isAdmin: false,
        participant: { name: 'Anna' },
        room: { id: room.id, slug: room.slug, defaultModel: 'openai/gpt-5-mini', status: 'active' },
        budget: { person: { spent: 0, limit: 2, remaining: 2 }, blockedBy: null },
      });
      expect(JSON.stringify(meResponse.body)).not.toContain(room.password);
    });

    it('gives no session on a wrong password, an unknown room or an invalid name', async () => {
      const admin = await adminClient();
      const room = await createRoom(admin);
      const client = new Client();

      const wrong = await joinAs(client, room, 'Anna', 'falsch-00-falsch');
      expect(wrong.status).toBe(401);
      expect(wrong.body).toMatchObject({
        code: 'wrong_password',
        message: 'Passwort falsch. Bitte prüf es und versuch es noch einmal.',
      });
      expect(client.cookies.has('cr_part')).toBe(false);
      expect((await client.call('GET', '/api/classroom/me')).body).toEqual({ mode: 'anonymous' });

      expect((await joinAs(client, { slug: 'gibt-es-nicht' }, 'Anna', room.password)).body.code).toBe('room_not_found');
      expect((await joinAs(client, room, '', room.password)).body.code).toBe('invalid_name');
      expect((await joinAs(client, room, 'x'.repeat(41), room.password)).status).toBe(400);
      expect((await client.call('POST', '/api/classroom/join', 'not an object')).status).toBe(400);
    });

    it('keeps identity and spend when the same name joins again', async () => {
      const admin = await adminClient();
      const room = await createRoom(admin);
      const laptop = new Client();
      await joinAs(laptop, room, 'Anna', room.password);

      const before = (await laptop.call('GET', '/api/classroom/me')).body;
      chargeParticipant(room.id, before.participant.id, 0.5);

      const tablet = new Client('198.51.100.99');
      expect((await joinAs(tablet, room, ' anna ', room.password)).status).toBe(200);

      const after = (await tablet.call('GET', '/api/classroom/me')).body;
      expect(after.participant.id).toBe(before.participant.id);
      expect(after.budget.person).toEqual({ spent: 0.5, limit: 2, remaining: 1.5 });

      const ben = new Client();
      await joinAs(ben, room, 'Ben', room.password);
      expect((await ben.call('GET', '/api/classroom/me')).body.budget.person.spent).toBe(0);
    });

    it('rate limits failed joins per IP and room without locking out other clients', async () => {
      const admin = await adminClient();
      const room = await createRoom(admin);
      const attacker = new Client('203.0.113.66');

      for (let i = 0; i < 50; i++) {
        expect((await joinAs(attacker, room, 'Eve', `falsch-${i}`)).status).toBe(401);
      }

      const blocked = await joinAs(attacker, room, 'Eve', 'falsch-again');
      expect(blocked.status).toBe(429);
      expect(blocked.body.code).toBe('rate_limited');
      expect(blocked.body.message).toContain('Fehlversuche');

      // The guessing address is stopped before the password check.
      expect((await joinAs(new Client('203.0.113.66'), room, 'Anna', room.password)).status).toBe(429);

      // Other addresses with the correct password still get in.
      expect((await joinAs(new Client('203.0.113.67'), room, 'Ben', room.password)).status).toBe(200);
    }, 30_000);

    it('leaves the room', async () => {
      const admin = await adminClient();
      const room = await createRoom(admin);
      const anna = new Client();
      await joinAs(anna, room, 'Anna', room.password);

      expect((await anna.call('POST', '/api/classroom/leave', {})).status).toBe(200);
      expect(anna.cookies.has('cr_part')).toBe(false);
      expect((await anna.call('GET', '/api/classroom/me')).body).toEqual({ mode: 'anonymous' });
    });

    it('lets the admin open the room as "Leitung"', async () => {
      const admin = await adminClient();
      const room = await createRoom(admin);

      expect((await admin.call('GET', '/api/classroom/me')).body).toEqual({ mode: 'admin' });
      expect((await admin.call('POST', `/api/classroom/admin/rooms/${room.id}/join`)).status).toBe(200);

      const meResponse = await admin.call('GET', '/api/classroom/me');
      expect(meResponse.body).toMatchObject({ mode: 'participant', isAdmin: true, participant: { name: 'Leitung' } });
    });
  });

  describe('shares (FR-11, FR-13)', () => {
    it('shares a project, serves it publicly and deletes it', async () => {
      const admin = await adminClient();
      const room = await createRoom(admin);
      const anna = new Client();
      await joinAs(anna, room, 'Anna', room.password);

      const files = {
        'index.html': { content: '<h1>Hallo</h1>', isBinary: false },
        'img/logo.png': { content: 'iVBORw0KGgo=', isBinary: true },
      };

      const created = await anna.call('POST', '/api/classroom/share', { title: 'Meine Seite', files });

      expect(created.status).toBe(201);
      expect(created.body.url).toBe(`http://localhost/s/${created.body.id}`);

      const stranger = new Client('192.0.2.200');
      const publicView = await stranger.call('GET', `/api/classroom/share/${created.body.id}`);
      expect(publicView.status).toBe(200);
      expect(publicView.body).toMatchObject({
        id: created.body.id,
        title: 'Meine Seite',
        authorName: '',
        roomSlug: room.slug,
        files,
      });
      expect(publicView.body.roomId).toBeUndefined();

      // The name is only shown to the leader and to members of the same room (NFR-02).
      expect((await anna.call('GET', `/api/classroom/share/${created.body.id}`)).body.authorName).toBe('Anna');
      expect((await admin.call('GET', `/api/classroom/share/${created.body.id}`)).body.authorName).toBe('Anna');

      const gallery = await admin.call('GET', `/api/classroom/admin/rooms/${room.id}/shares`);
      expect(gallery.body.shares).toHaveLength(1);
      expect(gallery.body.shares[0]).toMatchObject({ id: created.body.id, authorName: 'Anna', title: 'Meine Seite' });

      expect((await admin.call('DELETE', `/api/classroom/admin/shares/${created.body.id}`)).status).toBe(200);
      expect((await stranger.call('GET', `/api/classroom/share/${created.body.id}`)).body).toMatchObject({
        code: 'not_found',
        message: 'Geteiltes Projekt nicht gefunden.',
      });
      expect((await admin.call('DELETE', `/api/classroom/admin/shares/${created.body.id}`)).status).toBe(404);
    });

    it('rejects projects over SHARE_MAX_BYTES and requires a session', async () => {
      vi.stubEnv('SHARE_MAX_BYTES', '1024');

      const admin = await adminClient();
      const room = await createRoom(admin);
      const anna = new Client();
      await joinAs(anna, room, 'Anna', room.password);

      const big = await anna.call('POST', '/api/classroom/share', {
        title: 'Zu groß',
        files: { 'big.txt': { content: 'x'.repeat(2000), isBinary: false } },
      });
      expect(big.status).toBe(413);
      expect(big.body.code).toBe('too_large');
      expect(big.body.message).toContain('zu groß');

      const wire = await anna.call('POST', '/api/classroom/share', {
        title: 'Zu groß',
        files: { 'big.txt': { content: 'x'.repeat(10_000), isBinary: false } },
      });
      expect(wire.status).toBe(413);
      expect(wire.body.code).toBe('too_large');

      const anonymous = await new Client().call('POST', '/api/classroom/share', { title: 'x', files: {} });
      expect(anonymous.status).toBe(401);
      expect(anonymous.body.code).toBe('no_session');
    });

    it('limits shares per participant (429) and the total share size per room (413)', async () => {
      vi.stubEnv('SHARE_ROOM_MAX_BYTES', '3000');

      const admin = await adminClient();
      const room = await createRoom(admin);
      const anna = new Client();
      const ben = new Client();
      await joinAs(anna, room, 'Anna', room.password);
      await joinAs(ben, room, 'Ben', room.password);

      const files = (size: number) => ({ 'a.txt': { content: 'x'.repeat(size), isBinary: false } });

      expect((await anna.call('POST', '/api/classroom/share', { title: '1', files: files(1000) })).status).toBe(201);
      expect((await ben.call('POST', '/api/classroom/share', { title: '2', files: files(1000) })).status).toBe(201);

      const full = await ben.call('POST', '/api/classroom/share', { title: '3', files: files(1500) });
      expect(full.status).toBe(413);
      expect(full.body.code).toBe('room_storage_full');
      expect(full.body.message).toContain('Speicher für geteilte Projekte');

      for (let i = 0; i < 9; i++) {
        expect((await anna.call('POST', '/api/classroom/share', { title: 't', files: files(1) })).status).toBe(201);
      }

      const limited = await anna.call('POST', '/api/classroom/share', { title: 't', files: files(1) });
      expect(limited.status).toBe(429);
      expect(limited.body.code).toBe('rate_limited');
      expect(limited.body.message).toContain('viel geteilt');
      expect(limited.headers.get('Retry-After')).toBeTruthy();

      // Ben has his own budget of shares.
      expect((await ben.call('POST', '/api/classroom/share', { title: '4', files: files(1) })).status).toBe(201);
    });
  });

  describe('usage (FR-14)', () => {
    it('reports room and per-person sums that match', async () => {
      const admin = await adminClient();
      const room = await createRoom(admin);
      const ids: string[] = [];

      for (const name of ['Anna', 'Ben', 'Cem']) {
        const client = new Client();
        await joinAs(client, room, name, room.password);
        ids.push((await client.call('GET', '/api/classroom/me')).body.participant.id);
      }

      [0.12, 0.3, 0.07, 0.5, 0.01].forEach((cost, index) => chargeParticipant(room.id, ids[index % ids.length], cost));

      const usage = (await admin.call('GET', `/api/classroom/admin/rooms/${room.id}/usage`)).body;

      const personCost = usage.participants.reduce(
        (sum: number, person: { costUsd: number }) => sum + person.costUsd,
        0,
      );
      const personRequests = usage.participants.reduce(
        (sum: number, person: { requests: number }) => sum + person.requests,
        0,
      );

      expect(usage.participants).toHaveLength(3);
      expect(usage.room.requests).toBe(5);
      expect(personRequests).toBe(5);
      expect(personCost).toBeCloseTo(usage.room.costUsd, 10);
      expect(usage.room.costUsd).toBeCloseTo(1, 10);

      const overview = (await admin.call('GET', '/api/classroom/admin/overview')).body;
      expect(overview.rooms[0]).toMatchObject({ id: room.id, requestCount: 5, participantCount: 3 });
      expect(overview.rooms[0].spentUsd).toBeCloseTo(1, 10);
      expect(overview.global.blocked).toBe(false);
    });
  });

  describe('runtime', () => {
    it('returns 404 for classroom APIs when CLASSROOM_MODE=off', async () => {
      vi.stubEnv('CLASSROOM_MODE', 'off');
      expect((await new Client().call('GET', '/api/classroom/me')).status).toBe(404);
    });

    it('rejects foreign origins and accepts PUBLIC_URL behind a proxy', async () => {
      const evil = await new Client().call('POST', '/api/classroom/leave', {}, { origin: 'https://evil.example' });
      expect(evil.status).toBe(403);

      vi.stubEnv('PUBLIC_URL', 'https://coderaum.example.org');

      const proxied = await new Client().call(
        'POST',
        '/api/classroom/leave',
        {},
        { origin: 'https://coderaum.example.org' },
      );
      expect(proxied.status).toBe(200);
    });

    it('reports database health', async () => {
      const response = await new Client().call('GET', '/api/health');
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ status: 'healthy', db: 'ok' });
    });
  });
});
