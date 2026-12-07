import { describe, expect, it, vi } from 'vitest';
import { createParticipantCookie } from './auth';
import { getJoinPageData, requireEditorSession, startPageLoader } from './participant-pages';
import { closeRoom, createRoom, joinAsLeader } from './rooms';
import { roomInput, useClassroomTestEnv } from './test-helpers';

function withCookie(setCookie?: string) {
  return new Request('http://localhost/', {
    headers: setCookie ? { cookie: setCookie.split(';')[0] } : {},
  });
}

function redirectTarget(fn: () => unknown): string | null {
  try {
    fn();
    return null;
  } catch (error) {
    if (error instanceof Response) {
      return error.headers.get('Location');
    }

    throw error;
  }
}

function participantCookie() {
  const { room } = createRoom(roomInput());
  const { participant } = joinAsLeader(room.id);

  return { room, cookie: createParticipantCookie(withCookie(), { participantId: participant.id, roomId: room.id }) };
}

describe('participant page loaders', () => {
  useClassroomTestEnv();

  it('sends visitors without a room session from the editor to /start', () => {
    expect(redirectTarget(() => requireEditorSession(withCookie()))).toBe('/start');
    expect(redirectTarget(() => requireEditorSession(withCookie('cr_part=forged.value')))).toBe('/start');
  });

  it('lets participants into the editor, also after the room closed', () => {
    const { room, cookie } = participantCookie();

    expect(requireEditorSession(withCookie(cookie))).toBeNull();

    closeRoom(room.id);
    expect(requireEditorSession(withCookie(cookie))).toBeNull();
  });

  it('does nothing when classroom mode is off', () => {
    vi.stubEnv('CLASSROOM_MODE', 'off');

    expect(requireEditorSession(withCookie())).toBeNull();
    expect(redirectTarget(() => startPageLoader(withCookie()))).toBe('/');
    expect(redirectTarget(() => getJoinPageData('code-night'))).toBe('/');
  });

  it('shows /start only without a session', () => {
    expect(startPageLoader(withCookie())).toBeNull();

    const { cookie } = participantCookie();
    expect(redirectTarget(() => startPageLoader(withCookie(cookie)))).toBe('/');
  });

  it('returns room name and state for the join page without secrets', () => {
    const { room } = createRoom(roomInput({ name: 'Agentic Code Night' }));

    const open = getJoinPageData(room.slug.toUpperCase());
    expect(open).toEqual({ slug: room.slug, room: { state: 'open', name: 'Agentic Code Night' } });
    expect(JSON.stringify(open)).not.toMatch(/password|hash|budget/i);

    closeRoom(room.id);
    expect(getJoinPageData(room.slug).room).toEqual({ state: 'closed', name: 'Agentic Code Night' });

    expect(getJoinPageData('does-not-exist').room).toEqual({ state: 'not_found' });
    expect(getJoinPageData(undefined).room).toEqual({ state: 'not_found' });
  });
});
