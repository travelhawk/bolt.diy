import { describe, expect, it, vi } from 'vitest';
import { createAdminCookie, createParticipantCookie } from './auth';
import { getRootLoaderData } from './me';
import { createRoom, joinAsLeader } from './rooms';
import { roomInput, useClassroomTestEnv } from './test-helpers';
import { getLocale } from '~/lib/i18n/t';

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

  it('renders English when CLASSROOM_MODE=off and DEFAULT_LOCALE is not set (plain upstream)', () => {
    vi.stubEnv('CLASSROOM_MODE', 'off');
    vi.stubEnv('DEFAULT_LOCALE', '');

    expect(getRootLoaderData(new Request('http://localhost/'))).toEqual({ locale: 'en', classroom: null });
    expect(getLocale()).toBe('en');
  });

  it('renders German in classroom mode when DEFAULT_LOCALE is not set', () => {
    vi.stubEnv('DEFAULT_LOCALE', '');

    expect(getRootLoaderData(new Request('http://localhost/')).locale).toBe('de');
    expect(getLocale()).toBe('de');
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

  it('tells participants per room model whether it reads images; unknown stays unknown (FR-17)', () => {
    const { room } = createRoom(
      roomInput({
        models: [
          { id: 'a/vision', label: 'A', description: '', supportsImages: true },
          { id: 'b/text', label: 'B', description: '', supportsImages: false },
          { id: 'c/unknown', label: 'C', description: '' },
        ],
        defaultModel: 'a/vision',
      }),
    );

    const { participant } = joinAsLeader(room.id);

    const part = createParticipantCookie(new Request('http://localhost/'), {
      participantId: participant.id,
      roomId: room.id,
    });

    const data = getRootLoaderData(withCookies(part)).classroom;

    // No stored flag and an empty model cache (fresh start): unknown, not false.
    expect(data?.mode === 'participant' && data.room.models.map((model) => [model.id, model.supportsImages])).toEqual([
      ['a/vision', true],
      ['b/text', false],
      ['c/unknown', undefined],
    ]);
    expect(data?.mode === 'participant' && 'supportsImages' in data.room.models[2]).toBe(false);
  });
});
