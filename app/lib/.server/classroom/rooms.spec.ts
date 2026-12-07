import { describe, expect, it } from 'vitest';
import { recordUsage } from './budget';
import { getDb } from './db';
import type { ClassroomError } from './errors';
import { limiters } from './ratelimit';
import {
  closeRoom,
  createRoom,
  deleteRoom,
  duplicateRoom,
  generateRoomPassword,
  getRoom,
  getRoomPassword,
  getRoomStatus,
  joinAsLeader,
  joinRoom,
  normalizeParticipantName,
  setRoomPassword,
  slugify,
  toAdminRoom,
  toAvailableModels,
  validateRoomInput,
} from './rooms';
import { createShare } from './shares';
import { captureError, captureErrorAsync, roomInput, useClassroomTestEnv } from './test-helpers';

const MODELS = new Map([
  ['anthropic/claude-sonnet-4.5', 'Claude Sonnet 4.5'],
  ['openai/gpt-5-mini', 'GPT-5 mini'],
  ['google/gemini-3-flash', 'Gemini 3 Flash'],
  ['mistral/small', 'Mistral Small'],
]);

function validInput(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Agentic Code Night',
    leader: 'Michi',
    budgetTotalUsd: 30,
    budgetPersonUsd: 1.5,
    models: ['openai/gpt-5-mini', { id: 'anthropic/claude-sonnet-4.5', description: 'stark' }],
    endsAt: Date.now() + 60 * 60 * 1000,
    ...overrides,
  };
}

function validationError(overrides: Record<string, unknown>) {
  return captureError(() => validateRoomInput(validInput(overrides), { availableModels: MODELS })) as ClassroomError;
}

describe('room validation (FR-04)', () => {
  it('stores image support from the backend list, never from client input (FR-17)', () => {
    const available = toAvailableModels([
      { id: 'openai/gpt-5-mini', name: 'GPT-5 mini', inputPerMTok: 0, outputPerMTok: 0, supportsImages: false },
      { id: 'anthropic/claude-sonnet-4.5', name: 'Claude', inputPerMTok: 0, outputPerMTok: 0, supportsImages: true },
      { id: 'mistral/small', name: 'Mistral', inputPerMTok: 0, outputPerMTok: 0 },
    ]);

    const input = validateRoomInput(
      validInput({
        models: [
          { id: 'openai/gpt-5-mini', supportsImages: true },
          'anthropic/claude-sonnet-4.5',
          { id: 'mistral/small', supportsImages: true },
        ],
      }),
      { availableModels: available },
    );

    expect(input.models.map((model) => [model.id, model.supportsImages])).toEqual([
      ['openai/gpt-5-mini', false],
      ['anthropic/claude-sonnet-4.5', true],
      ['mistral/small', undefined],
    ]);

    // Without a backend list (duplicate, PATCH without models) the stored room data is kept.
    const kept = validateRoomInput(validInput({ models: input.models }), { availableModels: null });
    expect(kept.models.map((model) => model.supportsImages)).toEqual([false, true, undefined]);
  });

  it('accepts a valid room and fills labels and default model', () => {
    const input = validateRoomInput(validInput(), { availableModels: MODELS });

    expect(input.models).toEqual([
      { id: 'openai/gpt-5-mini', label: 'GPT-5 mini', description: '' },
      { id: 'anthropic/claude-sonnet-4.5', label: 'Claude Sonnet 4.5', description: 'stark' },
    ]);
    expect(input.defaultModel).toBe('openai/gpt-5-mini');
  });

  it.each([
    [{ name: '' }, 'name'],
    [{ name: 'x'.repeat(81) }, 'name'],
    [{ leader: 'x'.repeat(81) }, 'leader'],
    [{ budgetTotalUsd: 0 }, 'budgetTotalUsd'],
    [{ budgetTotalUsd: -1 }, 'budgetTotalUsd'],
    [{ budgetTotalUsd: 'abc' }, 'budgetTotalUsd'],
    [{ budgetPersonUsd: 0 }, 'budgetPersonUsd'],
    [{ budgetPersonUsd: 31 }, 'budgetPersonUsd'],
    [{ models: [] }, 'models'],
    [{ models: ['a', 'b', 'c', 'd'] }, 'models'],
    [{ models: ['unknown/model'] }, 'models'],
    [{ models: ['openai/gpt-5-mini', 'openai/gpt-5-mini'] }, 'models'],
    [{ defaultModel: 'google/gemini-3-flash' }, 'defaultModel'],
    [{ endsAt: Date.now() - 1000 }, 'endsAt'],
    [{ endsAt: 'not a date' }, 'endsAt'],
  ])('rejects %o with a German message for %s', (overrides, field) => {
    const error = validationError(overrides);

    expect(error.statusCode).toBe(400);
    expect(error.code).toBe('invalid_input');
    expect(error.field).toBe(field);
    expect(error.message).toMatch(/[äöüßA-Za-z]/);
    expect(error.message).not.toMatch(/^Please/);
  });

  it('accepts decimal commas and ISO dates', () => {
    const endsAt = new Date(Date.now() + 86_400_000).toISOString();
    const input = validateRoomInput(validInput({ budgetTotalUsd: '12,5', endsAt }), { availableModels: MODELS });

    expect(input.budgetTotalUsd).toBe(12.5);
    expect(input.endsAt).toBe(Date.parse(endsAt));
  });
});

describe('rooms', () => {
  useClassroomTestEnv();

  it('slugifies German names', () => {
    expect(slugify('Größe & Übung!')).toBe('groesse-uebung');
    expect(slugify('   ')).toBe('');
  });

  it('generates readable passwords and unique slugs', () => {
    expect(generateRoomPassword()).toMatch(/^[a-z]+-\d{4}-[a-z]+$/);

    const first = createRoom(roomInput({ name: 'Kurs' }));
    const second = createRoom(roomInput({ name: 'Kurs' }));

    expect(first.room.slug).toMatch(/^kurs-[a-z2-9]{4}$/);
    expect(second.room.slug).not.toBe(first.room.slug);
    expect(first.room.password_hash).not.toContain(first.password);
    expect(first.room.password_enc).not.toContain(first.password);
    expect(getRoomPassword(first.room)).toBe(first.password);
  });

  it('computes status from closed_at and ends_at', () => {
    const now = Date.now();
    expect(getRoomStatus({ ends_at: now + 1000, closed_at: null }, now)).toBe('active');
    expect(getRoomStatus({ ends_at: now, closed_at: null }, now)).toBe('closed');
    expect(getRoomStatus({ ends_at: now + 1000, closed_at: now - 1 }, now)).toBe('closed');
  });

  it('lets a participant re-join with the same name and keep identity (FR-07)', async () => {
    const { room, password } = createRoom(roomInput());
    const first = await joinRoom({ slug: room.slug, password, name: 'Anna' });
    const again = await joinRoom({ slug: room.slug.toUpperCase(), password: ` ${password} `, name: '  anna ' });

    expect(again.participant.id).toBe(first.participant.id);
    expect(again.participant.name).toBe('Anna');
  });

  it('rejects wrong passwords, closed rooms, unknown rooms and bad names', async () => {
    const { room, password } = createRoom(roomInput());
    const other = createRoom(roomInput({ name: 'Anderer Raum' }));

    const wrong = (await captureErrorAsync(() =>
      joinRoom({ slug: room.slug, password: other.password, name: 'Anna' }),
    )) as ClassroomError;
    expect(wrong.code).toBe('wrong_password');
    expect(wrong.statusCode).toBe(401);
    expect(wrong.message).toBe('Passwort falsch. Bitte prüf es und versuch es noch einmal.');

    expect(
      ((await captureErrorAsync(() => joinRoom({ slug: 'nope', password, name: 'Anna' }))) as ClassroomError).code,
    ).toBe('room_not_found');
    expect(
      ((await captureErrorAsync(() => joinRoom({ slug: room.slug, password, name: '' }))) as ClassroomError).code,
    ).toBe('invalid_name');
    expect(
      ((await captureErrorAsync(() => joinRoom({ slug: room.slug, password, name: 'x'.repeat(41) }))) as ClassroomError)
        .code,
    ).toBe('invalid_name');
    expect(
      ((await captureErrorAsync(() => joinRoom({ slug: room.slug, password, name: 'Leitung' }))) as ClassroomError)
        .code,
    ).toBe('invalid_name');

    closeRoom(room.id);

    const closed = (await captureErrorAsync(() =>
      joinRoom({ slug: room.slug, password, name: 'Anna' }),
    )) as ClassroomError;
    expect(closed.code).toBe('room_closed');
    expect(closed.statusCode).toBe(403);
  });

  it('stops a client over its own limit, but shared room limits never block a correct password', async () => {
    const { room, password } = createRoom(roomInput());

    for (let i = 0; i < 200; i++) {
      limiters.joinPerRoom.hit(room.id);
    }

    for (let i = 0; i < 50; i++) {
      limiters.joinPerIpRoom.hit(`203.0.113.9|${room.id}`);
    }

    const wrong = (await captureErrorAsync(() =>
      joinRoom({ slug: room.slug, password: 'falsch', name: 'Eve', ip: '203.0.113.9' }),
    )) as ClassroomError;
    expect(wrong.statusCode).toBe(429);

    // The guessing client is stopped before the password check, even with the right password.
    const blocked = (await captureErrorAsync(() =>
      joinRoom({ slug: room.slug, password, name: 'Eve', ip: '203.0.113.9' }),
    )) as ClassroomError;
    expect(blocked.statusCode).toBe(429);

    // The room bucket is full, but another client with the right password gets in.
    expect((await joinRoom({ slug: room.slug, password, name: 'Ben', ip: '198.51.100.1' })).participant.name).toBe(
      'Ben',
    );
  });

  it('counts parallel guesses before the async password check (no burst past the limit)', async () => {
    const { room, password } = createRoom(roomInput());
    const ip = '203.0.113.50';

    const results = await Promise.allSettled(
      Array.from({ length: 60 }, (_, i) => joinRoom({ slug: room.slug, password: `falsch-${i}`, name: 'Eve', ip })),
    );
    const codes = results.map((result) =>
      result.status === 'rejected' ? (result.reason as ClassroomError).statusCode : 200,
    );

    expect(codes.filter((code) => code === 401)).toHaveLength(50);
    expect(codes.filter((code) => code === 429)).toHaveLength(10);

    // The right password from the same client is refused now, without a password check.
    expect(
      ((await captureErrorAsync(() => joinRoom({ slug: room.slug, password, name: 'Eve', ip }))) as ClassroomError)
        .statusCode,
    ).toBe(429);
  }, 30_000);

  it('does not count successful joins against the client (a class behind one NAT)', async () => {
    const { room, password } = createRoom(roomInput());
    const ip = '198.51.100.7';

    // A class of 40 joins at the same moment, then 30 more people one after another.
    await Promise.all(
      Array.from({ length: 40 }, (_, i) => joinRoom({ slug: room.slug, password, name: `Person ${i}`, ip })),
    );

    for (let i = 40; i < 70; i++) {
      expect((await joinRoom({ slug: room.slug, password, name: `Person ${i}`, ip })).participant.name).toBe(
        `Person ${i}`,
      );
    }
  }, 30_000);

  it('accepts names up to 40 characters including emoji', () => {
    expect(normalizeParticipantName('🦊'.repeat(40)).name).toHaveLength(80);
    expect(normalizeParticipantName(' Ana\u0000 Lena ').name).toBe('Ana Lena');
  });

  it('duplicates settings with a new password and slug; the old password fails (FR-04)', async () => {
    const { room, password } = createRoom(roomInput({ endsAt: Date.now() + 1000 }));
    await joinRoom({ slug: room.slug, password, name: 'Anna' });

    const copy = duplicateRoom(room.id);

    expect(copy.room.id).not.toBe(room.id);
    expect(copy.room.slug).not.toBe(room.slug);
    expect(copy.password).not.toBe(password);
    expect(copy.room.name).toBe('Code Night (Kopie)');
    expect(copy.room.budget_total_usd).toBe(room.budget_total_usd);
    expect(copy.room.models_json).toBe(room.models_json);

    const admin = toAdminRoom(copy.room, { origin: 'http://localhost' });
    expect(admin.participantCount).toBe(0);
    expect(admin.joinUrl).toBe(`http://localhost/r/${copy.room.slug}`);

    expect(
      ((await captureErrorAsync(() => joinRoom({ slug: copy.room.slug, password, name: 'Anna' }))) as ClassroomError)
        .code,
    ).toBe('wrong_password');
    expect((await joinRoom({ slug: copy.room.slug, password: copy.password, name: 'Anna' })).room.id).toBe(
      copy.room.id,
    );
  });

  it('moves a past end date forward when duplicating a closed room', () => {
    const { room } = createRoom(roomInput());
    getDb()
      .prepare('UPDATE rooms SET ends_at = ? WHERE id = ?')
      .run(Date.now() - 1000, room.id);

    const copy = duplicateRoom(room.id);
    expect(copy.room.ends_at).toBeGreaterThan(Date.now());
    expect(getRoomStatus(copy.room)).toBe('active');
  });

  it('sets or regenerates the room password', async () => {
    const { room, password } = createRoom(roomInput());
    const generated = setRoomPassword(room.id);

    expect(generated).not.toBe(password);
    await expect(joinRoom({ slug: room.slug, password, name: 'Anna' })).rejects.toThrow();
    expect((await joinRoom({ slug: room.slug, password: generated, name: 'Anna' })).participant.name).toBe('Anna');

    expect(setRoomPassword(room.id, 'eigenes-passwort')).toBe('eigenes-passwort');
    expect(getRoomPassword(getRoom(room.id)!)).toBe('eigenes-passwort');
    expect((captureError(() => setRoomPassword(room.id, 'abc')) as ClassroomError).field).toBe('password');
  });

  it('deletes a room with participants, usage and shares (FR-05)', async () => {
    const { room, password } = createRoom(roomInput());
    const { participant } = await joinRoom({ slug: room.slug, password, name: 'Anna' });
    recordUsage({
      roomId: room.id,
      participantId: participant.id,
      model: 'm',
      kind: 'chat',
      inputTokens: 1,
      outputTokens: 1,
      costUsd: 0.01,
      costSource: 'gateway',
      status: 'ok',
    });
    createShare({
      roomId: room.id,
      participantId: participant.id,
      title: 'x',
      files: { 'a.txt': { content: 'a', isBinary: false } },
      maxBytes: 1000,
    });

    deleteRoom(room.id);

    const db = getDb();
    const count = (table: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
    expect(getRoom(room.id)).toBeUndefined();
    expect(count('participants')).toBe(0);
    expect(count('usage')).toBe(0);
    expect(count('shares')).toBe(0);
  });

  it('lets the admin join as "Leitung" and reuses that identity', () => {
    const { room } = createRoom(roomInput());
    const first = joinAsLeader(room.id);
    const second = joinAsLeader(room.id);

    expect(first.participant.name).toBe('Leitung');
    expect(second.participant.id).toBe(first.participant.id);
  });
});
