import { afterEach, describe, expect, it, vi } from 'vitest';
import { copyTaskImages, copyTaskTemplates } from './task-api';
import type { AdminTask, TaskImage } from '~/lib/classroom/types';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function image(id: string): TaskImage {
  return { id, url: `/api/classroom/task-images/${id}`, mime: 'image/png', sizeBytes: PNG.length };
}

function task(id: string, roomId: string, images: TaskImage[] = []): AdminTask {
  return {
    id,
    roomId,
    position: 1,
    title: id,
    body: 'Text',
    status: 'draft',
    startReleased: false,
    releasedAt: null,
    createdAt: 1,
    updatedAt: 1,
    images,
    shareCount: 0,
  };
}

describe('copyTaskImages (room duplicate, FR-17)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('uploads each image to the matching new task and counts the ones that failed', async () => {
    const source = [
      task('src-a', 'old', [image('a1'), image('a2')]),
      task('src-b', 'old'),
      task('src-c', 'old', [image('c1')]),
    ];

    const targets = [task('new-a', 'new'), task('new-b', 'new'), task('new-c', 'new')];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);

      if (url === '/api/classroom/admin/rooms/new/tasks') {
        return Response.json({ tasks: targets, currentTask: null, marker: 'new.1' });
      }

      if (url === '/api/classroom/task-images/a2') {
        return new Response('kaputt', { status: 500 });
      }

      if (url.startsWith('/api/classroom/task-images/')) {
        return new Response(PNG, { headers: { 'Content-Type': 'image/png' } });
      }

      if (url.endsWith('/images') && init?.method === 'POST') {
        return Response.json({ image: image('copy') }, { status: 201 });
      }

      return Response.json({ error: true, code: 'not_found', message: 'Nicht gefunden.' }, { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(copyTaskImages(source, 'new')).resolves.toBe(1);

    const uploads = fetchMock.mock.calls
      .filter(([, init]) => init?.method === 'POST')
      .map(([url, init]) => [String(url), (init?.body as Blob).size]);
    expect(uploads).toEqual([
      ['/api/classroom/admin/tasks/new-a/images', PNG.length],
      ['/api/classroom/admin/tasks/new-c/images', PNG.length],
    ]);
  });

  it('counts every image as failed when the new tasks cannot be listed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ error: true, code: 'server_error', message: 'Fehler.' }, { status: 500 })),
    );

    await expect(copyTaskImages([task('a', 'old', [image('a1'), image('a2')])], 'new')).resolves.toBe(2);
  });

  it('does nothing without images', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(copyTaskImages([task('a', 'old')], 'new')).resolves.toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('copyTaskTemplates (room duplicate, FR-19)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('copies each template to the matching new task by source task id and counts failures', async () => {
    const template = { title: 'Grundgerüst', sizeBytes: 10, fileCount: 1, createdAt: 1 };

    const source = [{ ...task('src-a', 'old'), template }, task('src-b', 'old'), { ...task('src-c', 'old'), template }];

    const targets = [task('new-a', 'new'), task('new-b', 'new'), task('new-c', 'new')];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input);

      if (url === '/api/classroom/admin/rooms/new/tasks') {
        return Response.json({ tasks: targets, currentTask: null, marker: 'new.1' });
      }

      if (url === '/api/classroom/admin/tasks/new-c/template') {
        return Response.json({ error: true, code: 'too_large', message: 'Zu groß.' }, { status: 413 });
      }

      return Response.json({ task: targets[0] });
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(copyTaskTemplates(source, 'new')).resolves.toBe(1);

    const posts = fetchMock.mock.calls
      .filter(([, init]) => (init as RequestInit | undefined)?.method === 'POST')
      .map(([url, init]) => [String(url), JSON.parse(String((init as RequestInit).body))]);
    expect(posts).toEqual([
      ['/api/classroom/admin/tasks/new-a/template', { fromTaskId: 'src-a' }],
      ['/api/classroom/admin/tasks/new-c/template', { fromTaskId: 'src-c' }],
    ]);
  });
});
