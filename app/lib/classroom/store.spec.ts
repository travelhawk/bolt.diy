import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  classroomStore,
  initClassroomFromLoader,
  isParticipantStore,
  leaveEditorIfSessionEnded,
  refreshClassroom,
} from './store';
import type { ClassroomMe } from './types';

const participant: ClassroomMe = {
  mode: 'participant',
  isAdmin: false,
  room: { id: 'r', slug: 's', name: 'Raum', models: [], defaultModel: 'm', endsAt: 1, status: 'active' },
  participant: { id: 'p', name: 'Anna' },
  budget: {
    person: { spent: 0, limit: 1, remaining: 1 },
    room: { spent: 0, limit: 1, remaining: 1 },
    global: { spent: 0, limit: 1, remaining: 1 },
    effectiveRemaining: 1,
    blockedBy: null,
  },
};

afterEach(() => {
  classroomStore.set(null);
  vi.unstubAllGlobals();
});

describe('classroom store', () => {
  it('fills from root loader data', () => {
    initClassroomFromLoader({ classroom: participant });
    expect(classroomStore.get()).toEqual(participant);
    expect(isParticipantStore.get()).toBe(true);

    initClassroomFromLoader({ mode: 'anonymous' });
    expect(isParticipantStore.get()).toBe(false);

    initClassroomFromLoader(undefined);
    expect(classroomStore.get()).toEqual({ mode: 'anonymous' });
  });

  it('refreshes from /api/classroom/me and keeps the old value on errors', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(participant));
    vi.stubGlobal('fetch', fetchMock);

    expect(await refreshClassroom()).toEqual(participant);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/classroom/me',
      expect.objectContaining({ credentials: 'same-origin' }),
    );

    fetchMock.mockRejectedValueOnce(new Error('offline'));
    expect(await refreshClassroom()).toEqual(participant);

    fetchMock.mockResolvedValueOnce(new Response('', { status: 404 }));
    expect(await refreshClassroom()).toBeNull();
  });
});

describe('session end in the editor', () => {
  const at = (pathname: string) => ({ pathname, assign: vi.fn() });

  it('goes to /start instead of falling back to the provider UI', () => {
    const editor = at('/chat/12');
    expect(leaveEditorIfSessionEnded(participant, { mode: 'anonymous' }, editor)).toBe(true);
    expect(editor.assign).toHaveBeenCalledWith('/start');

    expect(leaveEditorIfSessionEnded(participant, { mode: 'anonymous' }, at('/'))).toBe(true);
  });

  it('stays on non-editor pages and when the session is still a participant', () => {
    const share = at('/s/abc');
    expect(leaveEditorIfSessionEnded(participant, { mode: 'anonymous' }, share)).toBe(false);
    expect(share.assign).not.toHaveBeenCalled();
    expect(leaveEditorIfSessionEnded(participant, participant, at('/'))).toBe(false);
    expect(leaveEditorIfSessionEnded({ mode: 'anonymous' }, { mode: 'anonymous' }, at('/'))).toBe(false);
  });
});
