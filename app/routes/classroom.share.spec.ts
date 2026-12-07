import type { LoaderFunctionArgs } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { createRoom, joinAsLeader } from '~/lib/.server/classroom/rooms';
import { createShare } from '~/lib/.server/classroom/shares';
import { roomInput, useClassroomTestEnv } from '~/lib/.server/classroom/test-helpers';

vi.mock('~/components/classroom/share/SharedProjectView.client', () => ({ SharedProjectView: () => null }));

const { loader } = await import('./classroom.share');

type LoaderResult = { data: { share: Record<string, unknown> | null }; init?: ResponseInit | null };

const callLoader = async (id: string) =>
  (await loader({
    params: { id },
    context: {},
    request: new Request(`http://x/s/${id}`),
  } as unknown as LoaderFunctionArgs)) as unknown as LoaderResult;

describe('/s/:id loader', () => {
  useClassroomTestEnv();

  it('returns only metadata, without the files', async () => {
    const { room } = createRoom(roomInput());
    const { participant } = joinAsLeader(room.id);

    const { id } = createShare({
      roomId: room.id,
      participantId: participant.id,
      title: 'Wetter-App',
      files: { 'index.html': { content: '<h1>Hi</h1>', isBinary: false } },
      maxBytes: 10_000,
    });

    const result = await callLoader(id);

    expect(result.init?.status ?? 200).toBe(200);
    expect(result.data.share).toEqual({
      id,
      title: 'Wetter-App',
      createdAt: expect.any(Number),
      roomSlug: room.slug,
    });
    expect(result.data.share).not.toHaveProperty('files');
    expect(result.data.share).not.toHaveProperty('roomId');
    expect(result.data.share).not.toHaveProperty('authorName');
  });

  it('answers 404 for unknown ids', async () => {
    const result = await callLoader('does-not-exist-123');

    expect(result.init?.status).toBe(404);
    expect(result.data.share).toBeNull();
  });

  it('answers 404 when classroom mode is off', async () => {
    vi.stubEnv('CLASSROOM_MODE', 'off');

    const result = await callLoader('does-not-exist-123');

    expect(result.init?.status).toBe(404);
  });
});
