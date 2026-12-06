import { describe, expect, it, vi } from 'vitest';
import { createAdminCookie, createParticipantCookie } from './auth';
import { getRootLoaderData } from './me';
import { createRoom, joinAsLeader } from './rooms';
import { roomInput, useClassroomTestEnv } from './test-helpers';

function withCookies(...setCookies: string[]) {
  return new Request('http://localhost/', {
    headers: { cookie: setCookies.map((cookie) => cookie.split(';')[0]).join('; ') },
  });
}

describe('root loader data', () => {
  useClassroomTestEnv();

  it('returns null classroom data when CLASSROOM_MODE=off', () => {
    vi.stubEnv('CLASSROOM_MODE', 'off');
    vi.stubEnv('DEFAULT_LOCALE', 'en');

    expect(getRootLoaderData(new Request('http://localhost/'))).toEqual({ locale: 'en', classroom: null });
  });

  it('distinguishes anonymous, admin and participant', () => {
    vi.stubEnv('DEFAULT_LOCALE', 'de');

    const base = new Request('http://localhost/');
    expect(getRootLoaderData(base)).toEqual({ locale: 'de', classroom: { mode: 'anonymous' } });

    const admin = createAdminCookie(base);
    expect(getRootLoaderData(withCookies(admin)).classroom).toEqual({ mode: 'admin' });

    const { room } = createRoom(roomInput());
    const { participant } = joinAsLeader(room.id);
    const part = createParticipantCookie(base, { participantId: participant.id, roomId: room.id });
    const data = getRootLoaderData(withCookies(part)).classroom;

    expect(data).toMatchObject({
      mode: 'participant',
      isAdmin: false,
      room: { id: room.id, name: 'Code Night', status: 'active' },
      participant: { id: participant.id, name: 'Leitung' },
      budget: { blockedBy: null },
    });
  });
});
