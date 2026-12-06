import { afterEach, describe, expect, it, vi } from 'vitest';
import { classroomStore, initClassroomFromLoader, isParticipantStore, refreshClassroom } from './store';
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
