import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getTakenTask, resetRoomTasksForTests } from './room-tasks';
import { startTaskWithTemplate, takePendingTakeover, TemplateRequestError } from './task-template';
import type { RoomTask } from '~/lib/classroom/types';
import { setLocale } from '~/lib/i18n';
import { getAllChatRecords, getMessagesByUrlIdRaw, getSnapshot, openDatabase } from '~/lib/persistence/db';

const TASK: RoomTask = {
  id: 'task-12345678',
  title: 'Wetter-App',
  body: 'Baue eine Wetter-App.',
  releasedAt: 100,
  updatedAt: 100,
  images: [],
  hasTemplate: true,
};

const FILES = {
  'package.json': { content: JSON.stringify({ scripts: { dev: 'vite' } }), isBinary: false },
  'src/main.js': { content: 'console.log(1)', isBinary: false },
};

describe('startTaskWithTemplate (FR-19)', () => {
  let db: IDBDatabase;

  beforeEach(async () => {
    setLocale('de');
    resetRoomTasksForTests();
    sessionStorage.clear();
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.stubGlobal('IDBKeyRange', IDBKeyRange);
    db = (await openDatabase())!;
  });

  afterEach(() => {
    db.close();
    vi.unstubAllGlobals();
  });

  it('creates a new workspace with the template files and hands the task to that chat once, without an AI call', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL) => Response.json({ title: 'Grundgerüst', files: FILES }));

    const urlId = await startTaskWithTemplate(db, TASK, 'room-1', fetchMock as unknown as typeof fetch);

    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual(['/api/classroom/tasks/task-12345678/template']);

    const chat = await getMessagesByUrlIdRaw(db, urlId);
    expect(chat.description).toBe('Wetter-App');

    const snapshot = await getSnapshot(db, chat.id);
    expect(snapshot?.files['/home/project/src/main.js']).toMatchObject({ content: 'console.log(1)' });

    // The task counts as taken over in the new chat (share preselection) ...
    expect(getTakenTask(chat.id, 'room-1')).toEqual({ id: TASK.id, title: 'Wetter-App' });

    // ... and the chat page takes it into the input exactly once, only in that chat.
    expect(takePendingTakeover('other-chat')).toBeNull();
    expect(takePendingTakeover(chat.id)).toEqual(TASK);
    expect(takePendingTakeover(chat.id)).toBeNull();
  });

  it('creates nothing when the template is not available (draft, other room)', async () => {
    const fetchMock = vi.fn(async () => Response.json({ code: 'template_not_found' }, { status: 404 }));

    await expect(startTaskWithTemplate(db, TASK, 'room-1', fetchMock as unknown as typeof fetch)).rejects.toEqual(
      new TemplateRequestError(404),
    );
    expect(await getAllChatRecords(db)).toEqual([]);
    expect(takePendingTakeover('anything')).toBeNull();
  });
});
