import { describe, expect, it } from 'vitest';
import { requireRoomAiAccess } from './gate';
import { MODEL_A, MODEL_B, MODEL_OTHER, participantCookie, setupRoom } from './test-helpers';
import { recordUsage } from '~/lib/.server/classroom/budget';
import { ClassroomError } from '~/lib/.server/classroom/errors';
import { limiters } from '~/lib/.server/classroom/ratelimit';
import { closeRoom } from '~/lib/.server/classroom/rooms';
import { captureError, useClassroomTestEnv } from '~/lib/.server/classroom/test-helpers';

function request(cookie?: string) {
  return new Request('http://localhost/api/chat', { method: 'POST', headers: cookie ? { cookie } : {} });
}

function spend(roomId: string, participantId: string, costUsd: number) {
  recordUsage({
    roomId,
    participantId,
    model: MODEL_A,
    kind: 'chat',
    inputTokens: 10,
    outputTokens: 10,
    costUsd,
    costSource: 'gateway',
    status: 'ok',
  });
}

function gateError(cookie: string | undefined, model?: string) {
  const error = captureError(() => requireRoomAiAccess(request(cookie), { kind: 'chat', model }));
  expect(error).toBeInstanceOf(ClassroomError);

  return error as ClassroomError;
}

describe('requireRoomAiAccess', () => {
  useClassroomTestEnv({ MONTHLY_BUDGET_USD: '10' });

  it('rejects requests without a participant session with 401 no_session', () => {
    expect(gateError(undefined)).toMatchObject({ statusCode: 401, code: 'no_session' });
    expect(gateError('cr_part=forged.value')).toMatchObject({ statusCode: 401, code: 'no_session' });
  });

  it('rejects requests in a closed room with 403 room_closed', () => {
    const { room, anna } = setupRoom();
    closeRoom(room.id);

    const error = gateError(participantCookie(anna.id, room.id));
    expect(error).toMatchObject({ statusCode: 403, code: 'room_closed' });
    expect(error.message).toMatch(/geschlossen/);
  });

  it('rejects a model outside the room allowlist with 403 model_not_allowed', () => {
    const { room, anna } = setupRoom();

    const error = gateError(participantCookie(anna.id, room.id), MODEL_OTHER);
    expect(error).toMatchObject({ statusCode: 403, code: 'model_not_allowed' });
    expect(error.message).toMatch(/nicht freigegeben/);
  });

  it('returns the AI context with the requested or the default room model', () => {
    const { room, anna } = setupRoom();
    const cookie = participantCookie(anna.id, room.id);

    expect(requireRoomAiAccess(request(cookie), { kind: 'chat', model: MODEL_A })).toMatchObject({
      roomId: room.id,
      participantId: anna.id,
      kind: 'chat',
      model: MODEL_A,
      locale: 'de',
    });
    expect(requireRoomAiAccess(request(cookie), { kind: 'enhance' }).model).toBe(MODEL_B);
  });

  it('blocks a person whose budget is used up while others in the room continue (402 budget_person)', () => {
    const { room, anna, ben } = setupRoom({ budgetTotalUsd: 5, budgetPersonUsd: 1 });
    spend(room.id, anna.id, 1);

    const error = gateError(participantCookie(anna.id, room.id));
    expect(error).toMatchObject({ statusCode: 402, code: 'budget_person', message: 'Dein Budget ist aufgebraucht.' });
    expect(requireRoomAiAccess(request(participantCookie(ben.id, room.id)), { kind: 'chat' }).participantId).toBe(
      ben.id,
    );
  });

  it('blocks everybody in the room when the room budget is used up (402 budget_room)', () => {
    const { room, anna, ben } = setupRoom({ budgetTotalUsd: 2, budgetPersonUsd: 2 });
    spend(room.id, anna.id, 1);
    spend(room.id, ben.id, 1);

    for (const participant of [anna, ben]) {
      expect(gateError(participantCookie(participant.id, room.id))).toMatchObject({
        statusCode: 402,
        code: 'budget_room',
      });
    }
  });

  it('blocks all rooms when the global monthly budget is used up (402 budget_global)', () => {
    const first = setupRoom();
    const second = setupRoom();
    spend(first.room.id, first.anna.id, 1);
    recordUsage({
      roomId: null,
      participantId: null,
      model: MODEL_A,
      kind: 'chat',
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 9,
      costSource: 'gateway',
      status: 'ok',
    });

    expect(gateError(participantCookie(second.ben.id, second.room.id))).toMatchObject({
      statusCode: 402,
      code: 'budget_global',
    });
  });

  it('limits AI requests per participant, not per IP (429 rate_limited)', () => {
    const { room, anna, ben } = setupRoom();
    const annaCookie = participantCookie(anna.id, room.id);

    for (let i = 0; i < limiters.aiPerParticipant.max; i++) {
      requireRoomAiAccess(request(annaCookie), { kind: 'chat' });
    }

    const error = gateError(annaCookie);
    expect(error).toMatchObject({ statusCode: 429, code: 'rate_limited' });
    expect(error.headers?.['Retry-After']).toBeDefined();
    expect(requireRoomAiAccess(request(participantCookie(ben.id, room.id)), { kind: 'chat' }).participantId).toBe(
      ben.id,
    );
  });
});
